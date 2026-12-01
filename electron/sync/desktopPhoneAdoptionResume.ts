import { loadSyncGroupLocalAdoption } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { isMobileSyncPlatform } from '../../lib/platform/syncSchedulingPlatform.js';
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadDesktopSyncGroup } from '../database/syncGroupStore.js';

import { isDesktopCompanionSyncParticipating } from './desktopCompanionSyncPreference.js';
import { runDesktopSyncCoordinator } from './desktopSyncCoordinator.js';
import { notifyDesktopSyncGroupOverviewChanged } from './desktopSyncGroupOverviewNotifier.js';

/**
 * A phone's address as last advertised, by wire ID; the one kept with the adoption goes stale when its port
 * changes.
 */
const advertised = new Map<string, string>();

export async function isDesktopReplacingFromPhone(groupId: string) {
  const adoption = await loadSyncGroupLocalAdoption(createBetterSqliteDbPort(openDatabaseConnection().sqlite));
  return adoption?.groupId === groupId && isMobileSyncPlatform(adoption.providerPlatform);
}

/**
 * Only this computer can finish replacing its library with a phone's, so it goes back to that phone whenever
 * the phone shows up again: after the join window closed, or after a restart.
 * The phone is named by wire ID: it may be seen before this library has a device row for it.
 */
export async function resumeDesktopPhoneAdoption(wireDeviceId: string, endpointUrl?: string) {
  if (endpointUrl) advertised.set(wireDeviceId, endpointUrl);
  const route = await runWithDatabaseConnectionOwner(async () => {
    const adoption = await loadSyncGroupLocalAdoption(createBetterSqliteDbPort(openDatabaseConnection().sqlite));
    if (!adoption || syncWireDeviceId(adoption.providerDeviceId) !== wireDeviceId ||
        !isMobileSyncPlatform(adoption.providerPlatform)) return null;
    const group = loadDesktopSyncGroup();
    if (group?.group_id !== adoption.groupId || !isDesktopCompanionSyncParticipating()) return null;
    return {
      endpoint_url: advertised.get(wireDeviceId) ?? adoption.endpointUrl, group_id: adoption.groupId,
      local_device_id: group.local_device_identity_key, peer_device_id: adoption.providerDeviceId,
      peer_device_name: adoption.providerDeviceName, peer_platform: adoption.providerPlatform
    };
  });
  if (!route) return;
  await runDesktopSyncCoordinator('automatic', route);
  notifyDesktopSyncGroupOverviewChanged();
}

export function schedulePhoneAdoptionResume(wireDeviceId: string, endpointUrl?: string) {
  setImmediate(() => {
    void resumeDesktopPhoneAdoption(wireDeviceId, endpointUrl).catch((error) => {
      console.info('[sync-group] replacing this library with the phone data will retry', {
        error: error instanceof Error ? error.message : String(error), peerDeviceId: wireDeviceId
      });
    });
  });
}
