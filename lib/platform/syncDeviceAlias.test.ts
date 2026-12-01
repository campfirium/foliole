import { describe, expect, it } from 'vitest';

import { parseSyncDeviceAlias, resolveSyncDeviceAlias, syncDeviceAlias } from './syncDeviceAlias.js';
import { createSyncGroupDeviceIdentity } from './syncGroupUnifiedContract.js';

const GROUP = 'group-11111111-1111-4111-8111-111111111111';
const ANCHOR = '22222222-2222-4222-8222-222222222222';

// The Java and Swift tests assert these same vectors.
const VECTORS = [
  ['posix', '/Users/ada/Library/foliole.db',
    '85a2607309d4960d542c82f2670e94ad70e178f00568f3610513834d9a2ddca4'],
  ['posix', '/Users/张三/资料/foliole.db',
    'c0a8a8c91cb38ab0c31af0471d82fed6c9bf51b6265e5175f3c19142db0edc41'],
  ['windows', 'c:\\users\\张三\\foliole.db',
    '765b239c7543abcd8139892cdd06a49adf807e826544be740d9f827b7839e144']
] as const;

function identityKey(flavor: 'posix' | 'windows', libraryPath: string) {
  return createSyncGroupDeviceIdentity({ group_id: GROUP, device_anchor: ANCHOR,
    library_path: libraryPath, path_flavor: flavor }).identity_key;
}

describe('syncDeviceAlias', () => {
  it.each(VECTORS)('matches the shared %s vector for %s', (flavor, libraryPath, alias) => {
    expect(syncDeviceAlias(identityKey(flavor, libraryPath))).toBe(alias);
  });

  it('resolves a known device and reports an unknown alias as null', () => {
    const devices = VECTORS.map(([flavor, path]) => ({ device_identity_key: identityKey(flavor, path) }));
    expect(resolveSyncDeviceAlias(devices, VECTORS[1][2])).toBe(devices[1]);
    expect(resolveSyncDeviceAlias(devices.slice(0, 1), VECTORS[1][2])).toBeNull();
  });

  it('refuses an ambiguous alias and a raw identity key', () => {
    const device = { device_identity_key: identityKey('posix', VECTORS[0][1]) };
    expect(() => resolveSyncDeviceAlias([device, { ...device }], VECTORS[0][2]))
      .toThrow('sync_device_alias_ambiguous');
    expect(() => parseSyncDeviceAlias(device.device_identity_key)).toThrow('sync_device_alias_invalid');
  });
});
