import { resolveSyncDeviceAlias } from './syncDeviceAlias.js';
import { syncWireDeviceId } from './syncWireDeviceId.js';

/** The known device that puts `wireDeviceId` on the wire, or null when none or several do. */
export function syncDeviceForWireId<Device extends { device_identity_key: string }>(
  devices: readonly Device[],
  wireDeviceId: string
): Device | null {
  try {
    return resolveSyncDeviceAlias(devices, wireDeviceId, syncWireDeviceId);
  } catch {
    return null;
  }
}
