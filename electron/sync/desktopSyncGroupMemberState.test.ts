// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

import { FRAMED_SYNC_PROTOCOL_VERSION } from '../../lib/core/sync/framedSyncContract.js';
import type { SyncGroupMemberStatePayload } from '../../lib/platform/syncGroupMemberStateContract.js';
import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../lib/platform/syncProtocolContract.js';

const mocks = vi.hoisted(() => ({
  apply: vi.fn(),
  loadState: vi.fn(),
  post: vi.fn(),
  key: vi.fn(),
  markReady: vi.fn(),
  revokeReady: vi.fn(),
  replaceProvider: vi.fn(),
  resumePhone: vi.fn(),
  requestSync: vi.fn()
}));

vi.mock('../../lib/core/sync/syncGroupAdoptionSource.js', () => ({ replaceDepartedAdoptionProvider: mocks.replaceProvider }));
vi.mock('../database/betterSqliteDbPort.js', () => ({
  createBetterSqliteDbPort: () => ({ transaction: async (run: (tx: unknown) => unknown) => run({}) })
}));
vi.mock('../database/connection.js', () => ({
  openDatabaseConnection: () => ({ sqlite: {} }),
  runWithDatabaseConnectionOwner: async (run: () => unknown) => run()
}));
vi.mock('../database/syncGroupMemberStateStore.js', () => ({
  applyDesktopSyncGroupMemberState: mocks.apply,
  isDesktopSyncGroupDeviceBlocked: vi.fn(),
  loadDesktopSyncGroupMemberState: mocks.loadState
}));
vi.mock('../database/watchedFolderConflictDecisions.js', () => ({
  loadUnreconciledWatchedFolderConflictDecisions: () => []
}));
vi.mock('../import/keepImportMonitor.js', () => ({
  refreshKeepImportMonitorFromSettings: vi.fn()
}));
vi.mock('./desktopSyncGroupHttp.js', () => ({ postDesktopWorkgroupJson: mocks.post }));
vi.mock('./desktopSyncGroupMemberStateReadiness.js', async importOriginal => {
  const actual = await importOriginal<typeof import('./desktopSyncGroupMemberStateReadiness.js')>();
  return { ...actual,
    markDesktopSyncGroupMemberStateReady: mocks.markReady.mockImplementation(actual.markDesktopSyncGroupMemberStateReady),
    revokeDesktopSyncGroupMemberStateReadiness: mocks.revokeReady.mockImplementation(actual.revokeDesktopSyncGroupMemberStateReadiness) };
});
vi.mock('./desktopPhoneAdoptionResume.js', () => ({ schedulePhoneAdoptionResume: mocks.resumePhone }));
vi.mock('./desktopMemberSyncCadence.js', () => ({ requestDesktopHighValueSync: mocks.requestSync }));
vi.mock('./workgroupKeyStore.js', () => ({ loadDesktopWorkgroupKey: mocks.key }));

import { acceptDesktopSyncGroupMemberState, exchangeDesktopSyncGroupMemberState } from './desktopSyncGroupMemberState.js';
import { clearDesktopSyncGroupMemberStateReadiness, desktopSyncGroupMemberStateReadiness,
  readDesktopVerifiedMemberState } from './desktopSyncGroupMemberStateReadiness.js';
import { forgetDesktopSyncGroupPhone, rememberDesktopSyncGroupPhone } from './desktopSyncGroupPhoneEndpoints.js';
import { clearDesktopSyncGroupRoutes, saveDesktopSyncGroupRoute } from './desktopSyncGroupRoutes.js';

const groupId = 'group-test';
const sourceDeviceId = 'mac-source';
const receiverDeviceId = 'android-receiver';
const restore = {
  applied: true,
  event: {
    group_id: groupId,
    restore_id: 'restore-test',
    restored_at: '2026-10-06T00:00:00.000Z',
    source_device_identity_key: sourceDeviceId
  }
};

function memberState(): SyncGroupMemberStatePayload {
  return {
    contract_version: 3,
    protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR,
    devices: [],
    group_id: groupId,
    library_epoch: 'receiver-epoch',
    proof_revision: 0,
    source_proof_revisions: {},
    removals: [],
    restore: null,
    sender_device_identity_key: receiverDeviceId
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearDesktopSyncGroupMemberStateReadiness();
  mocks.key.mockReturnValue({ group_key: 'secret' });
  mocks.loadState.mockReturnValue(memberState());
  mocks.apply.mockReturnValue({
    localExited: false,
    normalSyncReady: false,
    state: { ...memberState(), restore, sender_device_identity_key: sourceDeviceId }
  });
});

it('rejects a missing peer descriptor in an exchange reply before apply and revokes readiness', async () => {
  const incoming = memberState();
  delete incoming.protocol;
  mocks.post.mockResolvedValueOnce(incoming);
  await expect(exchangeDesktopSyncGroupMemberState({
    endpoint_url: 'http://peer', group_id: groupId, local_device_id: sourceDeviceId,
    peer_device_id: receiverDeviceId, peer_device_name: 'Peer', peer_platform: 'android-capacitor'
  })).rejects.toThrow('sync_group_peer_incompatible:protocol_metadata_missing');
  expect(mocks.apply).not.toHaveBeenCalled();
  expect(mocks.markReady).not.toHaveBeenCalled();
  expect(mocks.revokeReady).toHaveBeenCalledWith(receiverDeviceId);
  expect(JSON.parse(mocks.post.mock.calls[0]![0].body).protocol).toEqual(CURRENT_SYNC_PROTOCOL_DESCRIPTOR);
});

it('allows the restore source to supply a new member with no restore state', () => {
  acceptDesktopSyncGroupMemberState(JSON.stringify(memberState()), receiverDeviceId);

  expect(mocks.markReady).toHaveBeenCalledWith(receiverDeviceId, 'restore', memberState());
  expect(mocks.revokeReady).not.toHaveBeenCalled();
});

it.each(['missing', 'legacy', 'version-35'] as const)('rejects %s protocol before applying or marking ready', kind => {
  const incoming = memberState();
  if (kind === 'missing') delete incoming.protocol;
  else if (kind === 'version-35') {
    incoming.protocol = { ...CURRENT_SYNC_PROTOCOL_DESCRIPTOR,
      version: 35, min_supported_version: 35, max_supported_version: 35 };
  } else {
    const transportCapability = `framed-sync-v${FRAMED_SYNC_PROTOCOL_VERSION}`;
    expect(CURRENT_SYNC_PROTOCOL_DESCRIPTOR.capabilities).toContain(transportCapability);
    incoming.protocol = { ...CURRENT_SYNC_PROTOCOL_DESCRIPTOR,
      capabilities: CURRENT_SYNC_PROTOCOL_DESCRIPTOR.capabilities.filter(value => value !== transportCapability) };
    expect(incoming.protocol.capabilities).not.toContain(transportCapability);
    expect(incoming.protocol.capabilities).toHaveLength(CURRENT_SYNC_PROTOCOL_DESCRIPTOR.capabilities.length - 1);
  }
  expect(() => acceptDesktopSyncGroupMemberState(JSON.stringify(incoming), receiverDeviceId))
    .toThrow(kind === 'version-35' ? 'sync_group_peer_incompatible:protocol_version_unsupported'
      : 'sync_group_peer_incompatible');
  expect(mocks.apply).not.toHaveBeenCalled();
  expect(mocks.markReady).not.toHaveBeenCalled();
  expect(mocks.revokeReady).toHaveBeenCalledWith(receiverDeviceId);
});

it.each([false, true])('keeps restore reception authorized after a reciprocal exchange (pending=%s)', async pending => {
  const incoming = memberState();
  if (pending) incoming.restore = { ...restore, applied: false };
  acceptDesktopSyncGroupMemberState(JSON.stringify(incoming), receiverDeviceId);
  expect(desktopSyncGroupMemberStateReadiness(receiverDeviceId)).toBe('restore');
  mocks.post.mockResolvedValueOnce(incoming);
  await exchangeDesktopSyncGroupMemberState({
    endpoint_url: 'http://peer', group_id: groupId, local_device_id: sourceDeviceId,
    peer_device_id: receiverDeviceId, peer_device_name: 'Peer', peer_platform: 'android-capacitor'
  });
  expect(desktopSyncGroupMemberStateReadiness(receiverDeviceId)).toBe('restore');
  expect(readDesktopVerifiedMemberState(receiverDeviceId)).toEqual(incoming);
});

it.each(['different-restore', 'already-applied', 'different-source'] as const)(
  'revokes restore reception after a reciprocal exchange with %s', async kind => {
    acceptDesktopSyncGroupMemberState(JSON.stringify(memberState()), receiverDeviceId);
    const incoming = { ...memberState(), restore: { ...restore, applied: kind === 'already-applied',
      event: { ...restore.event, restore_id: kind === 'different-restore' ? 'other-restore' : restore.event.restore_id } } };
    if (kind === 'different-source') mocks.apply.mockReturnValue({ localExited: false, normalSyncReady: false,
      state: { ...memberState(), restore, sender_device_identity_key: 'other-source' } });
    mocks.post.mockResolvedValueOnce(incoming);
    await exchangeDesktopSyncGroupMemberState({
      endpoint_url: 'http://peer', group_id: groupId, local_device_id: sourceDeviceId,
      peer_device_id: receiverDeviceId, peer_device_name: 'Peer', peer_platform: 'android-capacitor'
    });
    expect(desktopSyncGroupMemberStateReadiness(receiverDeviceId)).toBeNull();
    expect(() => readDesktopVerifiedMemberState(receiverDeviceId)).toThrow('sync_group_member_state_required');
  });

it.each([['stands in', true], ['cannot stand in', false]] as const)(
  'tells a member that %s for a departed provider at once', async (_, replaced) => {
    const peer = { endpoint_url: 'http://peer', group_id: groupId, local_device_id: sourceDeviceId,
      peer_device_id: receiverDeviceId, peer_device_name: 'Peer', peer_platform: 'desktop' };
    const applied = (provider: string) => ({ localExited: false, normalSyncReady: provider === receiverDeviceId,
      state: { ...memberState(), adopting_from: provider, sender_device_identity_key: sourceDeviceId } });
    mocks.post.mockResolvedValue(memberState());
    mocks.apply.mockReturnValueOnce(applied('gone-provider'));
    if (replaced) mocks.apply.mockReturnValueOnce(applied(receiverDeviceId));
    mocks.replaceProvider.mockResolvedValueOnce(replaced ? {} : null);
    const calls = mocks.post.mock.calls.length;
    const result = await exchangeDesktopSyncGroupMemberState(peer);
    expect(mocks.replaceProvider).toHaveBeenLastCalledWith({}, memberState(), 'http://peer');
    expect(mocks.post.mock.calls.length - calls).toBe(replaced ? 2 : 1);
    expect(result.normalSyncReady).toBe(replaced);
  });

it.each([['desktop', 1], ['android-capacitor', 0]] as const)(
  'lets a reporting %s that this computer would not dial stand in for a departed provider', async (platform, rounds) => {
    const peer = { endpoint_url: 'http://stand-in', group_id: groupId, local_device_id: sourceDeviceId,
      peer_device_id: receiverDeviceId, peer_device_name: 'Peer', peer_platform: platform };
    if (platform === 'desktop') saveDesktopSyncGroupRoute(peer);
    else rememberDesktopSyncGroupPhone(peer);
    mocks.apply.mockReturnValue({ localExited: false, normalSyncReady: false,
      state: { ...memberState(), adopting_from: 'gone-provider', sender_device_identity_key: sourceDeviceId } });
    mocks.replaceProvider.mockResolvedValueOnce({});
    try {
      acceptDesktopSyncGroupMemberState(JSON.stringify(memberState()), receiverDeviceId);
      await vi.waitFor(() => expect(mocks.replaceProvider).toHaveBeenCalledWith({}, memberState(), 'http://stand-in'));
      if (rounds) await vi.waitFor(() => expect(mocks.requestSync).toHaveBeenCalledTimes(rounds));
      else await vi.waitFor(() => expect(mocks.resumePhone).toHaveBeenCalled());
      expect(mocks.requestSync).toHaveBeenCalledTimes(rounds);
    } finally {
      clearDesktopSyncGroupRoutes();
      forgetDesktopSyncGroupPhone();
    }
  });
