import { beforeEach, expect, it, vi } from 'vitest';

import { syncWireDeviceId } from '../../../../../lib/platform/syncWireDeviceId';

const runtime = vi.hoisted(() => ({
  discover: vi.fn(),
  loadCandidates: vi.fn(),
  loadGroup: vi.fn(),
  native: true
}));

vi.mock('../../companionWorkspaceDiscovery', () => ({
  discoverCompanionDesktops: runtime.discover,
  loadCompanionDiscoveryCandidates: runtime.loadCandidates
}));
vi.mock('../../companionWorkspaceRuntimeRepository', () => ({
  isNativeCompanionNetworkRuntime: () => runtime.native,
  normalizeEndpointUrl: (value: string) => value,
  WORKSPACE_VERSION_PATH: '/api/workspace/version'
}));
vi.mock('../sync/syncGroupStore', () => ({ loadCompanionSyncGroup: runtime.loadGroup }));

import {
  bindCompanionWorkspaceSyncTarget,
  resolveReachableCompanionWorkspaceSyncEndpoints
} from './companionWorkspaceEndpoint';

const group = {
  created_at: '2026-08-26T00:00:00.000Z', display_name: 'Studio', group_id: 'group-1',
  local_device_identity_key: 'device-local', devices: [
    device('device-local', 'Local', 'android-capacitor'),
    device('device-mac', 'Mac', 'darwin'),
    device('device-mobile', 'Phone', 'android-capacitor'),
    { ...device('device-left', 'Left', 'win32'), state: 'left' as const }
  ]
};

function device(id: string, name: string, platform: string) {
  return {
    canonical_library_path: `/${id}`, contract_version: 1 as const, device_anchor: `${id}-anchor`,
    device_identity_key: id, device_name: name, joined_at: '2026-08-26T00:00:00.000Z',
    last_seen_at: null, left_at: null, platform, state: 'active' as const,
    updated_at: '2026-08-26T00:00:00.000Z'
  };
}

beforeEach(() => {
  runtime.native = true;
  runtime.loadGroup.mockReset().mockResolvedValue(group);
  runtime.loadCandidates.mockReset().mockResolvedValue([]);
  runtime.discover.mockReset().mockResolvedValue([{
    compatibility: { status: 'compatible' }, endpointUrl: 'http://mac:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-mac',
      provider_device_name: 'Mac', provider_platform: 'darwin' }
  }]);
});

it('routes only active remote Devices discovered in the same Sync Group', async () => {
  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641')).resolves.toEqual([{
    deviceId: 'device-mac', deviceName: 'Mac', endpointUrl: 'http://mac:38641', groupId: 'group-1', platform: 'darwin'
  }]);
  expect(runtime.discover).toHaveBeenCalledWith('http://old:38641', {
    requiredGroupId: 'group-1', fastDesktop: true
  });
});

it('keeps the protocol version negotiated with each discovered desktop', async () => {
  runtime.discover.mockResolvedValue([{
    compatibility: { negotiated_version: 25, status: 'compatible' }, endpointUrl: 'http://mac:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-mac',
      provider_device_name: 'Mac', provider_platform: 'darwin' }
  }]);

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641')).resolves.toEqual([{
    deviceId: 'device-mac', deviceName: 'Mac', endpointUrl: 'http://mac:38641',
    groupId: 'group-1', protocolVersion: 25, platform: 'darwin'
  }]);
});

it('routes a Windows 11 desktop using its product-facing discovery label', async () => {
  runtime.discover.mockResolvedValue([{
    compatibility: { status: 'compatible' }, endpointUrl: 'http://windows:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-windows',
      provider_device_name: 'Windows PC', provider_platform: 'Windows 11' }
  }]);

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641')).resolves.toEqual([{
    deviceId: 'device-windows', deviceName: 'Windows PC', endpointUrl: 'http://windows:38641',
    groupId: 'group-1', platform: 'Windows 11'
  }]);
});

it('selects the highest-ranked desktop when none is in the foreground', async () => {
  runtime.discover.mockResolvedValue([{
    compatibility: { status: 'compatible' }, endpointUrl: 'http://mac:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-mac',
      provider_device_name: 'Mac', provider_platform: 'darwin' }
  }, {
    compatibility: { status: 'compatible' }, endpointUrl: 'http://windows:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-windows',
      provider_device_name: 'Windows PC', provider_platform: 'win32' }
  }]);

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641')).resolves.toEqual([{
    deviceId: 'device-windows', deviceName: 'Windows PC', endpointUrl: 'http://windows:38641', groupId: 'group-1', platform: 'win32'
  }]);
});

it('routes companion sync through a discovered mobile Device', async () => {
  runtime.discover.mockResolvedValue([{
    compatibility: { status: 'compatible' }, endpointUrl: 'http://phone:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-mobile',
      provider_device_name: 'Phone', provider_platform: 'android-capacitor' }
  }]);

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://phone:38641'))
    .resolves.toEqual([{ deviceId: 'device-mobile', deviceName: 'Phone',
      endpointUrl: 'http://phone:38641', groupId: 'group-1', platform: 'android-capacitor' }]);
});

it('routes an authenticated same-group desktop before it exists in the local member list', async () => {
  runtime.loadGroup.mockResolvedValue({ ...group, devices: [group.devices[0]] });

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://accepted:38641')).resolves.toEqual([{
    deviceId: 'device-mac', deviceName: 'Mac', endpointUrl: 'http://mac:38641', groupId: 'group-1', platform: 'darwin'
  }]);
});

it('does not fall back to the accepted endpoint after remote Device inventory exists', async () => {
  runtime.discover.mockResolvedValue([]);

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641'))
    .rejects.toThrow('discovery_no_devices');
});

it('surfaces a same-group incompatible desktop instead of waiting indefinitely', async () => {
  runtime.discover.mockResolvedValue([{
    compatibility: { status: 'incompatible' }, endpointUrl: 'http://mac:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-mac' }
  }]);

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641'))
    .rejects.toThrow('discovery_incompatible');
});

it('rejects a target from another Sync Group', async () => {
  await expect(bindCompanionWorkspaceSyncTarget({ endpointUrl: 'http://mac:38641', groupId: 'group-2' }))
    .rejects.toThrow('sync_group_identity_mismatch');
});

it('keeps incompatible members visible after compatible targets in a mixed group', async () => {
  runtime.discover.mockResolvedValue([{
    compatibility: { status: 'incompatible' }, endpointUrl: 'http://old-phone:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-old-phone', provider_platform: 'android-capacitor' }
  }, {
    compatibility: { status: 'compatible' }, endpointUrl: 'http://mac:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-mac' }
  }]);
  const targets = await resolveReachableCompanionWorkspaceSyncEndpoints('http://mac:38641');
  expect(targets.map(target => [target.endpointUrl, target.protocolIncompatible])).toEqual([
    ['http://mac:38641', undefined], ['http://old-phone:38641', true]
  ]);
});

it('does not schedule an incompatible second desktop after selecting a compatible desktop', async () => {
  runtime.discover.mockResolvedValue([
    { compatibility: { status: 'compatible' }, endpointUrl: 'http://mac:38641',
      discovery: { group_id: 'group-1', provider_device_id: 'device-mac', provider_platform: 'macOS' } },
    { compatibility: { status: 'incompatible' }, endpointUrl: 'http://windows:38641',
      discovery: { group_id: 'group-1', provider_device_id: 'device-windows', provider_platform: 'Windows 11' } }
  ]);
  const targets = await resolveReachableCompanionWorkspaceSyncEndpoints('http://mac:38641');
  expect(targets.map(target => target.deviceId)).toEqual(['device-mac']);
});


it('syncs only with the desktop upstream even when a phone was discovered first', async () => {
  runtime.discover.mockResolvedValue([
    { compatibility: { status: 'compatible' }, endpointUrl: 'http://phone:38641',
      discovery: { group_id: 'group-1', provider_device_id: 'device-mobile', provider_platform: 'android-capacitor' } },
    { compatibility: { status: 'compatible' }, endpointUrl: 'http://mac:38641',
      discovery: { group_id: 'group-1', provider_device_id: 'device-mac', provider_platform: 'darwin' } }
  ]);
  const targets = await resolveReachableCompanionWorkspaceSyncEndpoints('http://mac:38641');
  expect(targets.map(target => target.deviceId)).toEqual(['device-mac']);
});

it('prefers the desktop in the foreground over one discovered earlier', async () => {
  runtime.discover.mockResolvedValue([{
    compatibility: { status: 'compatible' }, endpointUrl: 'http://mac:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-mac', provider_device_name: 'Mac',
      provider_platform: 'darwin', foreground: false }
  }, {
    compatibility: { status: 'compatible' }, endpointUrl: 'http://windows:38641',
    discovery: { group_id: 'group-1', provider_device_id: 'device-windows', provider_device_name: 'Windows PC',
      provider_platform: 'win32', foreground: true }
  }]);

  const targets = await resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641');
  expect(targets.map(item => item.deviceId)).toEqual(['device-windows']);
});

it('uses a higher-ranked phone as upstream only while no desktop is reachable', async () => {
  const phone = (id: string) => ({ compatibility: { status: 'compatible' }, endpointUrl: `http://${id}:38641`,
    discovery: { group_id: 'group-1', provider_device_id: syncWireDeviceId(id), provider_platform: 'android-capacitor' } });
  runtime.discover.mockResolvedValue([phone('device-aaa'), phone('device-mobile')]);
  const targets = await resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641', { mobilePeersOnly: true });
  expect(targets.map(target => target.deviceId)).toEqual(['device-mobile']);
  runtime.discover.mockResolvedValue([phone('device-aaa')]);
  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641', { mobilePeersOnly: true })).resolves.toEqual([]);
});

it('reaches a lower-ranked phone only on a manual round, since nobody is above this one', async () => {
  runtime.discover.mockResolvedValue([{ compatibility: { status: 'compatible' }, endpointUrl: 'http://aaa:38641',
    discovery: { group_id: 'group-1', provider_device_id: syncWireDeviceId('device-aaa'), provider_platform: 'ios-capacitor' } }]);

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641')).resolves.toEqual([]);
  const targets = await resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641', { manual: true });
  expect(targets.map(target => target.deviceId)).toEqual([syncWireDeviceId('device-aaa')]);
});

it('reports no other members instead of a failed search in a group that holds only this device', async () => {
  runtime.discover.mockResolvedValue([]);
  const onNoOtherMembers = vi.fn();
  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641', { onNoOtherMembers }))
    .rejects.toThrow('discovery_no_devices');
  runtime.loadGroup.mockResolvedValue({ ...group, devices: [group.devices[0]] });

  await expect(resolveReachableCompanionWorkspaceSyncEndpoints('http://old:38641', { onNoOtherMembers }))
    .resolves.toEqual([]);
  expect(onNoOtherMembers).toHaveBeenCalledOnce();
});
