import {
  createSyncGroupDeviceIdentity,
  devicePathFlavorFromCanonicalLibraryPath
} from './syncGroupUnifiedContract.js';
import { syncWireDeviceId } from './syncWireDeviceId.js';

/** How the approving device describes itself, inside the encrypted group info only. */
export interface SyncGroupJoinProviderDevice {
  device_identity_key: string;
  device_name: string;
  platform: string;
}

const INVALID = 'sync_group_provider_identity_invalid';

export function parseSyncGroupJoinProviderDevice(value: unknown): SyncGroupJoinProviderDevice {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(INVALID);
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).sort().join() !== 'device_identity_key,device_name,platform') throw new Error(INVALID);
  return {
    device_identity_key: text(raw.device_identity_key),
    device_name: text(raw.device_name),
    platform: text(raw.platform)
  };
}

/**
 * The provider a joiner records: the device that discovery named by `wireDeviceId`, rebuilt from the
 * identity it sent, in the group being joined.
 */
export function verifySyncGroupJoinProvider(
  info: { group_id: string; provider_device: SyncGroupJoinProviderDevice },
  wireDeviceId: string
) {
  const { device_identity_key: identityKey, device_name: deviceName, platform } = info.provider_device;
  if (syncWireDeviceId(identityKey) !== wireDeviceId) throw new Error(INVALID);
  const device = rebuildIdentity(identityKey, info.group_id);
  return { device, deviceName, platform };
}

function rebuildIdentity(identityKey: string, groupId: string) {
  try {
    const parts = JSON.parse(identityKey) as unknown[];
    const device = createSyncGroupDeviceIdentity({
      device_anchor: parts[2] as string, group_id: groupId, library_path: parts[3] as string,
      path_flavor: devicePathFlavorFromCanonicalLibraryPath(parts[3])
    });
    if (device.identity_key === identityKey) return device;
  } catch {
    // Reported below with the same code as a mismatch.
  }
  throw new Error(INVALID);
}

function text(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) throw new Error(INVALID);
  return value;
}
