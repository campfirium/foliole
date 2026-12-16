import { beforeEach, expect, it, vi } from 'vitest';

import { syncDeviceAlias } from '../../../../../lib/platform/syncDeviceAlias';

const runtime = vi.hoisted(() => ({
  apply: vi.fn(), discover: vi.fn(), loadCandidates: vi.fn(), loadGroup: vi.fn(), request: vi.fn()
}));

// Stands in an alias for the identity, so a match that skips translation fails here.
vi.mock('../../../../../lib/platform/syncWireDeviceId.js', async () => ({
  syncWireDeviceId: (await import('../../../../../lib/platform/syncDeviceAlias')).syncDeviceAlias
}));
vi.mock('../../companionWorkspaceDiscovery', () => ({
  discoverCompanionDesktops: runtime.discover, loadCompanionDiscoveryCandidates: runtime.loadCandidates
}));
vi.mock('../../companionWorkspaceRuntimeRepository', () => ({
  FolioleCompanionSync: {
    desktopHttpRequest: runtime.request, loadDiscoveryCandidates: async () => ({ candidates: [] })
  },
  isNativeCompanionNetworkRuntime: () => true,
  normalizeEndpointUrl: (value: string) => value,
  WORKSPACE_VERSION_PATH: '/api/workspace/version'
}));
vi.mock('../sync/syncGroupStore', () => ({ loadCompanionSyncGroup: runtime.loadGroup }));
vi.mock('../sync/syncGroupMemberStateStore', () => ({
  applyCompanionSyncGroupMemberState: runtime.apply,
  isCompanionSyncGroupDeviceBlocked: async () => false,
  loadCompanionPendingRestoreSource: async () => null,
  loadCompanionSyncGroupMemberState: async () => ({ sender_device_identity_key: 'device-local' })
}));
vi.mock('../sync/framed/companionRequestSyncPeerState.js', () => ({ rememberCompanionRequestSyncPeerState: vi.fn() }));
vi.mock('./signedRequest', () => ({
  createSignedRequestHeaders: vi.fn(), prepareNativeCompanionWorkgroupRequest: async () => ({ body: '', headers: {} })
}));

import { loadCompanionResourceProviders } from './companionResourceProviders';
import { exchangeCompanionSyncGroupMemberState } from './companionSyncGroupMemberState';
import { resolveReachableCompanionWorkspaceSyncEndpoints } from './companionWorkspaceEndpoint';

const MAC = 'identity-/Users/张三/foliole.db';
const device = (id: string, platform: string) => ({ device_identity_key: id, device_name: id, platform, state: 'active' });
const found = (id: string) => ({
  compatibility: { status: 'compatible' }, endpointUrl: `http://${id === MAC ? 'mac' : 'local'}`,
  discovery: { group_id: 'group-1', provider_device_id: syncDeviceAlias(id), provider_platform: 'darwin' }
});

beforeEach(() => {
  vi.clearAllMocks();
  runtime.loadGroup.mockResolvedValue({ group_id: 'group-1', local_device_identity_key: 'device-local',
    devices: [device('device-local', 'android-capacitor'), device(MAC, 'darwin')] });
  runtime.discover.mockResolvedValue([found('device-local'), found(MAC)]);
  runtime.loadCandidates.mockResolvedValue([found('device-local'), found(MAC)]);
  runtime.apply.mockResolvedValue({ local_exited: false, normal_sync_ready: true, state: {} });
});

it('names discovered peers by identity and leaves this device out', async () => {
  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old'))
    .resolves.toEqual([expect.objectContaining({ deviceId: MAC, endpointUrl: 'http://mac' })]);
  await expect(loadCompanionResourceProviders('http://old'))
    .resolves.toMatchObject({ providers: [{ deviceId: MAC }] });
});

it('takes the identity of an unnamed peer from a reply that matches its wire ID', async () => {
  const reply = (sender: string) => ({ status: 200, body: JSON.stringify({
    contract_version: 3, devices: [], group_id: 'group-1', library_epoch: 'epoch', proof_revision: 0,
    removals: [], restore: null, source_proof_revisions: {}, sender_device_identity_key: sender
  }) });
  const target = { deviceId: syncDeviceAlias(MAC), endpointUrl: 'http://mac', groupId: 'group-1' };

  runtime.request.mockResolvedValue(reply(MAC));
  await expect(exchangeCompanionSyncGroupMemberState(target)).resolves.toMatchObject({ peerDeviceId: MAC });
  expect(runtime.apply).toHaveBeenLastCalledWith(expect.anything(), MAC);

  runtime.request.mockResolvedValue(reply('someone-else'));
  await expect(exchangeCompanionSyncGroupMemberState(target))
    .resolves.toMatchObject({ peerDeviceId: target.deviceId });
  expect(runtime.apply).toHaveBeenLastCalledWith(expect.anything(), target.deviceId);
});
