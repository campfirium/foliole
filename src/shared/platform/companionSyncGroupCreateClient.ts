import { createSyncGroupDeviceIdentity } from '../../../lib/platform/syncGroupUnifiedContract';

import { createCompanionSyncGroup } from './companion/sync/syncGroupStore';
import { createCompanionUuid } from './companionUuid';
import { FolioleCompanionSync } from './companionWorkspaceRuntimeRepository';

export async function createCompanionOwnSyncGroup(databasePath: string) {
  const facts = await FolioleCompanionSync.loadSyncGroupDeviceIdentity({ database_path: databasePath });
  return createCompanionSyncGroup({
    device: createSyncGroupDeviceIdentity({ device_anchor: facts.device_anchor,
      group_id: `group-${createCompanionUuid()}`, library_path: facts.canonical_library_path,
      path_flavor: facts.path_flavor }),
    deviceName: facts.device_name,
    platform: facts.platform,
    workgroupKey: randomWorkgroupKey()
  });
}

/** The same shape a computer creates: 32 random bytes, base64url without padding. */
function randomWorkgroupKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
