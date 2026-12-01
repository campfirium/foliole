import { createSyncGroupDeviceIdentity } from '../../lib/platform/syncGroupUnifiedContract.js';
import { registerSyncGroupDevice, loadDesktopSyncGroup, loadDesktopSyncGroupInfo } from '../database/syncGroupStore.js';

import { DesktopSyncGroupJoinProvider } from './syncGroupJoinProvider.js';

let active: { groupId: string; provider: DesktopSyncGroupJoinProvider } | null = null;

export function loadDesktopSyncGroupJoinProvider() {
  const groupInfo = loadDesktopSyncGroupInfo();
  if (!groupInfo) {
    active?.provider.clear();
    active = null;
    return null;
  }
  if (active?.groupId === groupInfo.group_id) return active.provider;
  active?.provider.clear();
  const provider = new DesktopSyncGroupJoinProvider({ ...groupInfo, provider_device: localProviderDevice() }, async (device) => {
    registerSyncGroupDevice({
      device: createSyncGroupDeviceIdentity({
        device_anchor: device.device_anchor,
        group_id: groupInfo.group_id,
        library_path: device.canonical_library_path,
        path_flavor: device.path_flavor
      }),
      deviceName: device.device_name,
      platform: device.platform
    });
  });
  active = { groupId: groupInfo.group_id, provider };
  return provider;
}

function localProviderDevice() {
  const group = loadDesktopSyncGroup();
  const local = group?.devices.find((device) => device.device_identity_key === group.local_device_identity_key);
  if (!local) throw new Error('sync_group_local_device_missing');
  return { device_identity_key: local.device_identity_key, device_name: local.device_name, platform: local.platform };
}

export function clearDesktopSyncGroupJoinProvider() {
  active?.provider.clear();
  active = null;
}
