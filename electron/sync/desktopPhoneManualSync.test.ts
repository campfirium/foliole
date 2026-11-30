// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  activity: vi.fn(async () => undefined), hasSessions: vi.fn((): boolean => false), round: vi.fn()
}));
vi.mock('./desktopSyncActivityStore.js', () => ({ recordDesktopSyncActivity: runtime.activity }));
vi.mock('./desktopSyncChangeSessions.js', () => ({ desktopSyncChangeSessions: () => ({ hasSessions: runtime.hasSessions }) }));
vi.mock('./desktopSyncGroupTransport.js', () => ({ continueDesktopSyncGroupSync: runtime.round }));

import { syncDesktopPhonesNow } from './desktopPhoneManualSync.js';
import { forgetDesktopSyncGroupPhone, rememberDesktopSyncGroupPhone } from './desktopSyncGroupPhoneEndpoints.js';
import { lanPeerHttp } from './lanPeerHttp.js';

const phone = { endpoint_url: 'http://phone:38641', group_id: 'group', local_device_id: 'mac',
  peer_device_id: 'phone', peer_device_name: 'Phone', peer_platform: 'android' };
const terminal = () => runtime.activity.mock.calls.map((call) => (call as unknown[])[1] as Record<string, unknown>)
  .find((event) => event.kind === 'run_finished');

beforeEach(() => {
  vi.clearAllMocks();
  rememberDesktopSyncGroupPhone(phone);
  runtime.round.mockResolvedValue({ complete: true });
  vi.spyOn(lanPeerHttp, 'fetch').mockResolvedValue({ ok: true } as never);
});

afterEach(() => {
  forgetDesktopSyncGroupPhone();
  vi.restoreAllMocks();
});

it('runs one manual round with an open phone', async () => {
  await expect(syncDesktopPhonesNow('group')).resolves.toBe(true);
  expect(runtime.round).toHaveBeenCalledWith(phone, undefined, { manualPhone: true });
  expect(terminal()).toMatchObject({ result: 'completed' });
});

it('leaves a phone that syncs on its own alone', async () => {
  runtime.hasSessions.mockReturnValueOnce(true);
  await expect(syncDesktopPhonesNow('group')).resolves.toBe(false);
  expect(runtime.round).not.toHaveBeenCalled();
  expect(runtime.activity).not.toHaveBeenCalled();
});

it('waits for the phone instead of failing when it cannot be synced', async () => {
  vi.mocked(lanPeerHttp.fetch).mockRejectedValueOnce(new Error('timeout'));
  await syncDesktopPhonesNow('group');
  expect(runtime.round).not.toHaveBeenCalled();
  expect(terminal()).toMatchObject({ result: 'partial', waiting_for: 'mobile' });

  runtime.round.mockRejectedValueOnce(new Error('request_sync_foreground_ended'));
  await expect(syncDesktopPhonesNow('group')).resolves.toBe(true);
  expect(runtime.activity.mock.calls.every((call) => (call as unknown[])[1] &&
    ((call as unknown[])[1] as { status: string }).status !== 'failed')).toBe(true);
});
