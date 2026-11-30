import { loadSyncGroupLocalAdoption } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { isMobileSyncPlatform } from '../../lib/platform/syncSchedulingPlatform.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadDesktopSyncGroup } from '../database/syncGroupStore.js';

import { isDesktopCompanionSyncParticipating } from './desktopCompanionSyncPreference.js';
import { runDesktopSyncCoordinator } from './desktopSyncCoordinator.js';

/** A phone's address as last advertised; the one kept with the adoption goes stale when its port changes. */
const advertised = new Map<string, string>();

/**
 * Only this computer can finish replacing its library with a phone's, so it goes back to that phone whenever
 * the phone shows up again: after the join window closed, or after a restart.
 */
export async function resumeDesktopPhoneAdoption(deviceId: string, endpointUrl?: string) {
  if (endpointUrl) advertised.set(deviceId, endpointUrl);
  const route = await runWithDatabaseConnectionOwner(async () => {
    const adoption = await loadSyncGroupLocalAdoption(createBetterSqliteDbPort(openDatabaseConnection().sqlite));
    if (adoption?.providerDeviceId !== deviceId || !isMobileSyncPlatform(adoption.providerPlatform)) return null;
    const group = loadDesktopSyncGroup();
    if (group?.group_id !== adoption.groupId || !isDesktopCompanionSyncParticipating()) return null;
    return {
      endpoint_url: advertised.get(deviceId) ?? adoption.endpointUrl, group_id: adoption.groupId,
      local_device_id: group.local_device_identity_key, peer_device_id: deviceId,
      peer_device_name: adoption.providerDeviceName, peer_platform: adoption.providerPlatform
    };
  });
  if (route) await runDesktopSyncCoordinator('automatic', route);
}

export function schedulePhoneAdoptionResume(deviceId: string, endpointUrl?: string) {
  setImmediate(() => {
    void resumeDesktopPhoneAdoption(deviceId, endpointUrl).catch((error) => {
      console.info('[sync-group] replacing this library with the phone data will retry', {
        error: error instanceof Error ? error.message : String(error), peerDeviceId: deviceId
      });
    });
  });
}
