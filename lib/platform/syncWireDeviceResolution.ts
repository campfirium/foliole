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

/** A peer without a device row is addressed by its wire ID until its member state reply names the identity behind it. */
export function syncMemberStateReplySender(peerDeviceId: string, reply: unknown) {
  const sender = (reply as { sender_device_identity_key?: unknown } | null)?.sender_device_identity_key;
  return typeof sender === 'string' && sender && syncWireDeviceId(sender) === peerDeviceId
    ? sender : peerDeviceId;
}
