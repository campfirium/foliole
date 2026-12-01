// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';

import { syncDeviceAlias } from '../../lib/platform/syncDeviceAlias.js';
import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../lib/platform/syncProtocolContract.js';

const IDENTITY = 'identity-/Users/张三/foliole.db';
const state = vi.hoisted(() => ({
  onService: null as null | ((event: unknown) => void),
  exchange: vi.fn(async (): Promise<{ peerDeviceId: string }> => ({ peerDeviceId: '' })),
  resumePhone: vi.fn(),
  rows: [] as Array<{ device_identity_key: string; platform: string; state: string }>
}));

// Stands in an alias for the identity, so discovery that skips translation fails here.
vi.mock('../../lib/platform/syncWireDeviceId.js', async () => ({
  syncWireDeviceId: (await import('../../lib/platform/syncDeviceAlias.js')).syncDeviceAlias
}));
vi.mock('./desktopPhoneAdoptionResume.js', () => ({ schedulePhoneAdoptionResume: state.resumePhone }));
vi.mock('../database/connection.js', () => ({ runWithDatabaseConnectionOwner: async (run: () => unknown) => run() }));
vi.mock('../database/syncGroupMemberStateStore.js', () => ({ loadDesktopSyncGroupMemberState: vi.fn() }));
vi.mock('../database/syncGroupStore.js', () => ({ loadDesktopSyncGroup: () => ({ devices: state.rows }) }));
vi.mock('../database/settingsStore.js', () => ({ loadJsonSetting: () => null, saveJsonSetting: vi.fn() }));
vi.mock('./desktopDnsSdRecoverySession.js', () => ({
  startRecoverableDesktopDnsSdSession: (callbacks: { onService: (event: unknown) => void }) => {
    state.onService = callbacks.onService;
    return { stop: vi.fn(), recover: vi.fn() };
  }
}));
vi.mock('./desktopSyncGroupMemberState.js', () => ({
  exchangeDesktopSyncGroupMemberState: state.exchange,
  publishDesktopSyncGroupMemberState: vi.fn()
}));

import {
  loadDesktopSyncGroupMemberEndpoints,
  startDesktopSyncGroupMemberStateSession
} from './desktopSyncGroupMemberStateSession.js';
import { loadDesktopSyncGroupPhoneEndpoints } from './desktopSyncGroupPhoneEndpoints.js';
import { lanPeerHttp } from './lanPeerHttp.js';

const group = { group_id: 'group', local_device_identity_key: 'mac', created_at: '2026-12-01',
  devices: [], display_name: 'Test' };
let session: ReturnType<typeof startDesktopSyncGroupMemberStateSession> | undefined;

async function announce() {
  vi.spyOn(lanPeerHttp, 'fetch').mockImplementation(vi.fn(async () => ({
    ok: true, json: async () => ({ group_id: 'group', provider_device_id: syncDeviceAlias(IDENTITY),
      provider_platform: 'Windows 11', protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR })
  })) as unknown as typeof fetch);
  session = startDesktopSyncGroupMemberStateSession(group, vi.fn());
  state.onService?.({ kind: 'found', service: { name: 'peer', fqdn: 'peer', interfaceIndex: 1,
    addresses: ['192.0.2.10'], host: 'windows.local.', port: 38641,
    txt: { group_id: 'group', device_id: syncDeviceAlias(IDENTITY), runtime_instance_id: 'one' } } });
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
}

afterEach(() => {
  session?.stop();
  state.rows = [];
  vi.clearAllMocks();
});

it('names a peer that joined after the session started from the current rows', async () => {
  state.rows = [{ device_identity_key: IDENTITY, platform: 'Windows 11', state: 'active' }];
  state.exchange.mockResolvedValue({ peerDeviceId: IDENTITY });
  await announce();
  expect(state.exchange).toHaveBeenCalledWith(expect.objectContaining({ peer_device_id: IDENTITY }));
  expect(loadDesktopSyncGroupMemberEndpoints('group').map(peer => peer.peer_device_id)).toEqual([IDENTITY]);
});

it('keeps no endpoint for an unnamed peer until its member state reply names it', async () => {
  let reply: (value: { peerDeviceId: string }) => void = () => undefined;
  state.exchange.mockImplementation(() => new Promise(resolve => { reply = resolve; }));
  await announce();
  expect(state.exchange).toHaveBeenCalledWith(
    expect.objectContaining({ peer_device_id: syncDeviceAlias(IDENTITY) }));
  expect(loadDesktopSyncGroupMemberEndpoints('group')).toEqual([]);
  reply({ peerDeviceId: IDENTITY });
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
  expect(loadDesktopSyncGroupMemberEndpoints('group').map(peer => peer.peer_device_id)).toEqual([IDENTITY]);
});

it('does not keep a dialable phone under its wire ID while no row names it', async () => {
  session = startDesktopSyncGroupMemberStateSession(group, vi.fn());
  state.onService?.({ kind: 'found', service: { name: 'phone', fqdn: 'phone', interfaceIndex: 1,
    addresses: ['192.0.2.11'], host: 'phone.local.', port: 38641,
    txt: { group_id: 'group', device_id: syncDeviceAlias(IDENTITY), provider_platform: 'android' } } });
  await vi.dynamicImportSettled();
  expect(loadDesktopSyncGroupPhoneEndpoints('group')).toEqual([]);
  expect(state.resumePhone).toHaveBeenCalledWith(syncDeviceAlias(IDENTITY), 'http://192.0.2.11:38641');
});
