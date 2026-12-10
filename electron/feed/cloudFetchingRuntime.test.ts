// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

import { CLOUD_FETCHING_SETTINGS_KEY, CLOUD_FETCHING_STATE_KEY } from '../../lib/core/feed/cloudFetchingRules.js';

const { secrets, settings } = vi.hoisted(() => ({ secrets: new Map<string, string>(), settings: new Map<string, unknown>() }));

vi.mock('../database/settingsStore.js', () => ({
  loadJsonSetting: (key: string) => settings.get(key) ?? null,
  saveJsonSetting: (key: string, value: unknown) => { settings.set(key, value); }
}));
vi.mock('../security/publishDeviceSecretStore.js', () => ({
  hasPublishDeviceSecret: (file: string) => secrets.has(file),
  readPublishDeviceSecret: (file: string) => secrets.get(file) ?? null,
  writePublishDeviceSecret: (file: string, _label: string, value: string) => { secrets.set(file, value); }
}));
vi.mock('../database/connection.js', () => ({ runWithDatabaseConnectionOwner: <T>(run: () => T) => run() }));

const { loadCloudFetchingSettingsView, saveCloudFetchingSettings } = await import('./cloudFetchingRuntime.js');

const URL = 'https://buffer.example.workers.dev';
const TOKEN = 'buffer-token-0123456789';
const NOW = Date.parse('2026-12-08T12:00:00.000Z');

function answering(status: number, body: string) {
  return vi.fn(async () => new Response(body, { headers: { 'content-type': 'application/json' }, status }));
}

const healthy = JSON.stringify({ lastRunAt: '2026-12-08T11:55:00.000Z', protocol: 2, sourceFailures: [{ failures: 4, id: 'blocked' }], storageFull: false });

beforeEach(() => {
  secrets.clear();
  settings.clear();
});

it('turns the buffer on only after it answers with the address and token', async () => {
  const fetch = answering(200, healthy);
  const result = await saveCloudFetchingSettings({ enabled: true, token: TOKEN, url: URL }, fetch);
  expect(fetch).toHaveBeenCalledWith(`${URL}/v1/status`, expect.objectContaining({ headers: expect.objectContaining({ authorization: `Bearer ${TOKEN}` }) }));
  expect(result.failure).toBeNull();
  expect(result.view).toMatchObject({ cloudFailingSourceIds: ['blocked'], enabled: true, lastRunAt: '2026-12-08T11:55:00.000Z', storageFull: false });
});

it('saves nothing when the check fails, and says why', async () => {
  const refused = await saveCloudFetchingSettings({ enabled: true, token: TOKEN, url: URL }, answering(401, '{"error":"unauthorized"}'));
  expect(refused.failure).toMatchObject({ kind: 'refused' });
  expect(refused.view).toMatchObject({ enabled: false, hasToken: false, url: '' });
  expect(settings.has(CLOUD_FETCHING_SETTINGS_KEY)).toBe(false);

  const limited = await saveCloudFetchingSettings({ enabled: true, token: TOKEN, url: URL }, answering(429, '<html>Error 1027</html>'));
  expect(limited.failure).toMatchObject({ kind: 'edge' });
  expect(secrets.size).toBe(0);
});

it('checks again with the stored token when only the switch changes, and not at all when turning off', async () => {
  await saveCloudFetchingSettings({ enabled: true, token: TOKEN, url: URL }, answering(200, healthy));
  const fetch = answering(200, healthy);
  await saveCloudFetchingSettings({ enabled: false, url: URL }, fetch);
  expect(fetch).not.toHaveBeenCalled();
  await saveCloudFetchingSettings({ enabled: true, url: URL }, fetch);
  expect(fetch).toHaveBeenCalledOnce();
});

it('marks an enabled buffer stopped once its last run is two hours old', () => {
  settings.set(CLOUD_FETCHING_SETTINGS_KEY, { enabled: true, url: URL });
  settings.set(CLOUD_FETCHING_STATE_KEY, { lastRunAt: '2026-12-08T09:00:00.000Z', url: URL });
  expect(loadCloudFetchingSettingsView(NOW).stalled).toBe(true);
  settings.set(CLOUD_FETCHING_STATE_KEY, { lastRunAt: null, url: URL });
  expect(loadCloudFetchingSettingsView(NOW).stalled).toBe(false);
  settings.set(CLOUD_FETCHING_SETTINGS_KEY, { enabled: false, url: URL });
  settings.set(CLOUD_FETCHING_STATE_KEY, { lastRunAt: '2026-12-08T09:00:00.000Z', url: URL });
  expect(loadCloudFetchingSettingsView(NOW).stalled).toBe(false);
});
