// @vitest-environment node
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { WebContents } from 'electron';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CLOUD_FETCHING_SETTINGS_KEY, CLOUD_FETCHING_STATE_KEY } from '../../lib/core/feed/cloudFetchingRules.js';
import { insertFeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import type { CloudFetchingProgressEvent, CloudFetchingResult } from '../../lib/platform/nativeFeedContract.js';
import { closeDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';
import { handleInvokeRequest } from '../ipc/commands.js';
import { IPC_CLOUD_FETCHING_DEPLOY_PROGRESS } from '../ipc/contracts.js';

import { stopCloudFetchingDeploy } from './cloudFetchingCommands.js';
import { oauthToken, startCloudflareFixture, testUrl } from './cloudFetchingDeploy.testSupport.js';
import { loadCloudFetchingSettingsView } from './cloudFetchingRuntime.js';
import { startOAuthFixture } from './cloudflareOAuth.testSupport.js';
import { openFeedDatabase } from './feedRuntime.js';

let root = '';
let cloud: Awaited<ReturnType<typeof startCloudflareFixture>>;
let oauth: Awaited<ReturnType<typeof startOAuthFixture>>;
const encrypted = vi.hoisted(() => vi.fn((value: string) => Buffer.from(value).reverse()));
const appState = vi.hoisted(() => ({ packaged: false }));

vi.mock('electron', () => ({
  app: {
    get isPackaged() { return appState.packaged; },
    getAppPath: () => path.resolve('dist/electron'),
    getPath: () => root,
    getVersion: () => '0.0.0'
  },
  BrowserWindow: { fromWebContents: () => null, getFocusedWindow: () => null, getAllWindows: () => [] },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: encrypted,
    decryptString: (value: Buffer) => Buffer.from(value).reverse().toString()
  },
  net: {},
  session: { fromPartition: () => ({ fetch: (url: string, init: RequestInit) => fetch(url, init) }) },
  shell: { openExternal: (url: string) => oauth.openExternal(url) }
}));

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: root, app_cache_dir: path.join(root, 'cache'), app_config_dir: path.join(root, 'config'),
    app_log_dir: path.join(root, 'logs')
  })
}));

function makeRenderer() {
  const progress: CloudFetchingProgressEvent[] = [];
  const sender = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    send: (channel: string, event: CloudFetchingProgressEvent) => {
      if (channel === IPC_CLOUD_FETCHING_DEPLOY_PROGRESS) progress.push(event);
    }
  });
  return {
    progress,
    invoke: (command: string, args?: Record<string, unknown>) =>
      handleInvokeRequest({ command, ...(args ? { args } : {}) }, { sender: sender as unknown as WebContents })
  };
}

beforeEach(async () => {
  appState.packaged = false;
  root = await mkdtemp(path.join(os.tmpdir(), 'foliole-feed-oauth-'));
  oauth = await startOAuthFixture();
  cloud = await startCloudflareFixture();
  cloud.state.expectedCode = await readFile('docs/cloud-fetching/worker.js', 'utf8');
  oauth.state.onRevoke = () => { cloud.state.revoked = true; };
  encrypted.mockClear();
  const nativeFetch = fetch;
  vi.stubGlobal('fetch', (input: string | URL, init: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === 'dash.cloudflare.com') return oauth.request(url.href, init);
    if (url.hostname === 'api.cloudflare.com' || url.hostname.endsWith('.workers.dev')) return cloud.request(url.href, init);
    return nativeFetch(input, init);
  });
  vi.stubEnv('FOLIOLE_CLOUDFLARE_OAUTH_CLIENT_ID', 'local-test-client');
  initializeDatabase();
});

afterEach(async () => {
  await stopCloudFetchingDeploy();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  closeDatabaseConnection();
  await Promise.all([oauth.close(), cloud.close()]);
  await rm(root, { recursive: true, force: true });
});

async function authorizeInBrowser() {
  await vi.waitFor(() => expect(oauth.state.authorization).not.toBeNull(), { interval: 5 });
  expect((await fetch(oauth.callback())).status).toBe(200);
}

it('connects from the native command, resumes only for its requesting window, saves the connection and runs first collection', async () => {
  await runWithDatabaseConnectionOwner(() => insertFeedSubscription(openFeedDatabase(), {
    id: 'public-feed', feedUrl: 'https://feed.example.com/atom.xml', siteUrl: null, title: 'Example'
  }));
  cloud.state.accounts.push({ id: 'other', name: 'Other' });
  const page = makeRenderer();
  const pending = page.invoke(NATIVE_COMMANDS.startCloudFetchingDeploy, { action: 'connect' });
  await authorizeInBrowser();
  await vi.waitFor(() => expect(page.progress.some(({ stage }) => stage === 'needs-account')).toBe(true), { interval: 5 });
  const prompt = page.progress.find((event) => event.stage === 'needs-account')!;
  const response = { kind: 'account', promptId: prompt.promptId, accountId: 'owner' };
  await expect(makeRenderer().invoke(NATIVE_COMMANDS.respondCloudFetchingDeploy, response)).resolves.toBe(false);
  await expect(page.invoke(NATIVE_COMMANDS.respondCloudFetchingDeploy, { ...response, promptId: 'old' })).resolves.toBe(false);
  await expect(page.invoke(NATIVE_COMMANDS.respondCloudFetchingDeploy, response)).resolves.toBe(true);
  const result = await pending as CloudFetchingResult;
  expect(result.status, result.status === 'failed' ? result.reason : undefined).toBe('completed');
  expect(encrypted.mock.calls).not.toContainEqual([oauthToken]);
  expect(result).toMatchObject({
    status: 'completed', view: { enabled: true, hasToken: true, managed: true, url: testUrl, lastSyncAt: expect.any(String) }
  });
  expect(cloud.state.pushed).toEqual([{ id: 'public-feed', url: 'https://feed.example.com/atom.xml' }]);
  expect(oauth.state.revokedTokens).toEqual([oauthToken]);
  expect(encrypted.mock.calls).toEqual([[cloud.state.worker?.token]]);
  expect(await readdir(root)).toContain('feed-buffer-token.bin');
  const settings = [loadJsonSetting(CLOUD_FETCHING_SETTINGS_KEY), loadJsonSetting(CLOUD_FETCHING_STATE_KEY)];
  expect(JSON.stringify([result, settings, page.progress])).not.toContain(oauthToken);
  closeDatabaseConnection();
  expect(loadCloudFetchingSettingsView()).toMatchObject({ enabled: true, managed: true, url: testUrl, hasToken: true });

  await expect(page.invoke(NATIVE_COMMANDS.startCloudFetchingDeploy, { action: 'disconnect' })).resolves.toMatchObject({
    status: 'completed', view: { enabled: false, url: '', hasToken: false }
  });
  expect(await readdir(root)).not.toContain('feed-buffer-token.bin');
  expect(cloud.state.worker).not.toBeNull();
});

it('revokes on a Cloudflare failure and preserves the prior persisted settings', async () => {
  const saved = { enabled: false, url: 'https://manual.example.com' };
  saveJsonSetting(CLOUD_FETCHING_SETTINGS_KEY, saved);
  cloud.state.scheduleStatus = 503;
  const page = makeRenderer();
  const pending = page.invoke(NATIVE_COMMANDS.startCloudFetchingDeploy, { action: 'connect' });
  await authorizeInBrowser();
  await expect(pending).resolves.toEqual({ status: 'failed', reason: 'unavailable', revocationFailed: false });
  expect(oauth.state.revokedTokens).toEqual([oauthToken]);
  expect(loadJsonSetting(CLOUD_FETCHING_SETTINGS_KEY)).toEqual(saved);
  expect(encrypted).not.toHaveBeenCalled();
});

it.each([
  { mode: 'packaged', packaged: true, override: 'local-test-client', clientId: '6b0b68371854653be7bf3cf4ebbfdf98' },
  { mode: 'development with no override', packaged: false, override: undefined, clientId: '6b0b68371854653be7bf3cf4ebbfdf98' },
  { mode: 'development with a private client', packaged: false, override: 'local-test-client', clientId: 'local-test-client' }
])('opens OAuth with the expected client in $mode and closes the callback on cancellation', async ({ packaged, override, clientId }) => {
  appState.packaged = packaged;
  vi.stubEnv('FOLIOLE_CLOUDFLARE_OAUTH_CLIENT_ID', override);
  const page = makeRenderer();
  const pending = page.invoke(NATIVE_COMMANDS.startCloudFetchingDeploy, { action: 'connect' });
  await vi.waitFor(() => expect(oauth.state.authorization?.searchParams.get('client_id')).toBe(clientId), { interval: 5 });
  const callback = oauth.callback();
  await expect(makeRenderer().invoke(NATIVE_COMMANDS.cancelCloudFetchingDeploy)).resolves.toBe(false);
  await expect(page.invoke(NATIVE_COMMANDS.cancelCloudFetchingDeploy)).resolves.toBe(true);
  await expect(pending).resolves.toEqual({ status: 'cancelled' });
  await expect(fetch(callback)).rejects.toThrow();
  expect(loadJsonSetting(CLOUD_FETCHING_SETTINGS_KEY)).toBeNull();
  expect(oauth.state.exchanges).toBe(0);
});

it('abandons authorization when the application closes the active library', async () => {
  const page = makeRenderer();
  const pending = page.invoke(NATIVE_COMMANDS.startCloudFetchingDeploy, { action: 'connect' });
  await vi.waitFor(() => expect(oauth.state.authorization).not.toBeNull(), { interval: 5 });
  const callback = oauth.callback();
  closeDatabaseConnection();
  await expect(pending).resolves.toEqual({ status: 'cancelled' });
  await expect(fetch(callback)).rejects.toThrow();
  expect(cloud.state.seen).toEqual([]);
});
