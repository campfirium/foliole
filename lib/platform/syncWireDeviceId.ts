import type { SyncDeviceAlias } from './syncDeviceAlias.js';

/**
 * The only switch point for the device ID that TypeScript hosts put on the wire.
 * Protocol 39 sends the identity key itself; callers keep full identities on both sides of it.
 */
export function syncWireDeviceId(identityKey: string): SyncDeviceAlias {
  return identityKey as SyncDeviceAlias;
}
