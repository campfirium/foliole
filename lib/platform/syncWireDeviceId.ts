import { syncDeviceAlias, type SyncDeviceAlias } from './syncDeviceAlias.js';

/**
 * The only switch point for the device ID that TypeScript hosts put on the wire. It is an alias of
 * the identity key, which embeds the library path; callers keep full identities on both sides of it.
 */
export function syncWireDeviceId(identityKey: string): SyncDeviceAlias {
  return syncDeviceAlias(identityKey);
}
