import { describe, expect, it } from 'vitest';

import { IOS_HOSTED_PROVIDER_DEVICE_ID, IOS_HOSTED_SYNC_GROUP_ID } from './iosHostedSyncGroupContract.js';
import { syncDeviceAlias } from './syncDeviceAlias.js';
import { parseSyncGroupJoinProviderDevice, verifySyncGroupJoinProvider } from './syncGroupJoinProviderDevice.js';
import { createSyncGroupDeviceIdentity, type DevicePathFlavor } from './syncGroupUnifiedContract.js';

function identity(libraryPath: string, flavor: DevicePathFlavor = 'posix', groupId = 'group-1') {
  return createSyncGroupDeviceIdentity({ device_anchor: '11111111-1111-4111-8111-111111111111',
    group_id: groupId, library_path: libraryPath, path_flavor: flavor });
}

function info(identityKey: string) {
  return { group_id: 'group-1',
    provider_device: { device_identity_key: identityKey, device_name: 'Provider', platform: 'macOS' } };
}

describe('Sync Group join provider device', () => {
  it.each([
    identity('/Users/张三/foliole.db'),
    identity('D:\\Foliole\\foliole.db', 'windows')
  ])('records the device discovery named: $canonical_library_path', (device) => {
    expect(verifySyncGroupJoinProvider(info(device.identity_key), syncDeviceAlias(device.identity_key)))
      .toEqual({ device, deviceName: 'Provider', platform: 'macOS' });
  });

  it('rejects an identity other than the one discovery named', () => {
    const named = identity('/Users/ada/foliole.db').identity_key;
    const sent = identity('/Users/eve/foliole.db').identity_key;
    expect(() => verifySyncGroupJoinProvider(info(sent), syncDeviceAlias(named)))
      .toThrow('sync_group_provider_identity_invalid');
    expect(() => verifySyncGroupJoinProvider(info(named), named))
      .toThrow('sync_group_provider_identity_invalid');
  });

  it('rejects an identity from another group or one that does not rebuild', () => {
    for (const sent of [identity('/db', 'posix', 'group-other').identity_key, 'desktop-a',
      '[1,"group-1","11111111-1111-4111-8111-111111111111","/a/../db"]']) {
      expect(() => verifySyncGroupJoinProvider(info(sent), syncDeviceAlias(sent)))
        .toThrow('sync_group_provider_identity_invalid');
    }
  });

  it('accepts the hosted iOS provider identity', () => {
    const hosted = { group_id: IOS_HOSTED_SYNC_GROUP_ID, provider_device: {
      device_identity_key: IOS_HOSTED_PROVIDER_DEVICE_ID, device_name: 'Acceptance Provider', platform: 'macOS' } };
    expect(verifySyncGroupJoinProvider(hosted, syncDeviceAlias(IOS_HOSTED_PROVIDER_DEVICE_ID)).device.identity_key)
      .toBe(IOS_HOSTED_PROVIDER_DEVICE_ID);
  });

  it('requires exactly the three provider fields', () => {
    expect(() => parseSyncGroupJoinProviderDevice(undefined)).toThrow('sync_group_provider_identity_invalid');
    expect(() => parseSyncGroupJoinProviderDevice({ device_identity_key: 'a', device_name: 'b' }))
      .toThrow('sync_group_provider_identity_invalid');
  });
});
