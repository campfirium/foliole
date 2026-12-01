import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

const ALIAS_DOMAIN = 'foliole-sync-device-alias-v1\n';
const ALIAS_PATTERN = /^[0-9a-f]{64}$/u;

/** Wire stand-in for a device identity key, which embeds the library path. */
export type SyncDeviceAlias = string & { readonly __syncDeviceAlias: unique symbol };

export function syncDeviceAlias(identityKey: string): SyncDeviceAlias {
  if (!identityKey) throw new Error('sync_device_identity_required');
  return bytesToHex(sha256(utf8ToBytes(`${ALIAS_DOMAIN}${identityKey}`))) as SyncDeviceAlias;
}

export function parseSyncDeviceAlias(value: unknown): SyncDeviceAlias {
  if (typeof value !== 'string' || !ALIAS_PATTERN.test(value)) {
    throw new Error('sync_device_alias_invalid');
  }
  return value as SyncDeviceAlias;
}

/** Returns null when no known device carries the alias. */
export function resolveSyncDeviceAlias<Device extends { device_identity_key: string }>(
  devices: readonly Device[],
  alias: string,
  aliasOf: (identityKey: string) => string = syncDeviceAlias
): Device | null {
  const matches = devices.filter((device) => aliasOf(device.device_identity_key) === alias);
  if (matches.length > 1) throw new Error('sync_device_alias_ambiguous');
  return matches[0] ?? null;
}
