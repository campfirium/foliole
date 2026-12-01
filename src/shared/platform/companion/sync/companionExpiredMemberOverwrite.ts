import { loadSyncGroupCoverage, loadSyncGroupLocalExpiry, SYNC_GROUP_ACTIVE_MEMBERS_SQL,
  isSyncGroupMemberCurrent, type SyncGroupMemberRow } from '../../../../../lib/core/sync/syncGroupCoverageStore';
import { beginSyncGroupLocalAdoption, loadSyncGroupLocalAdoption } from '../../../../../lib/core/sync/syncGroupLocalAdoption';
import { isMobileSyncPlatform } from '../../../../../lib/platform/syncSchedulingPlatform.js';
import { syncWireDeviceId } from '../../../../../lib/platform/syncWireDeviceId.js';
import { createCompanionUuid } from '../../companionUuid';
import { discoverCompanionDesktops } from '../../companionWorkspaceDiscovery';
import { getIosCompanionDatabaseOwner } from '../runtime/iosCompanionDatabaseBootstrap';

import { loadCompanionSyncGroup } from './syncGroupStore';

/** A device silent past the group's history window can only resume by taking the group's data. */
export async function loadCompanionSyncGroupMemberExpired(groupId: string) {
  return getIosCompanionDatabaseOwner().read(db => loadSyncGroupLocalExpiry(db, groupId));
}

/**
 * After the user confirms, an expired phone replaces its library through the ordinary join overwrite.
 * It stays a member; changes it never synced are not kept.
 */
export async function beginCompanionExpiredMemberOverwrite(preferredEndpointUrl: string) {
  const group = await loadCompanionSyncGroup();
  if (!group) throw new Error('sync_group_current_peer_unavailable');
  const reachable = await discoverCompanionDesktops(preferredEndpointUrl, { requiredGroupId: group.group_id })
    .catch(() => []);
  await getIosCompanionDatabaseOwner().runWriter(db => db.transaction(async tx => {
    if (await loadSyncGroupLocalAdoption(tx)) throw new Error('sync_group_local_adoption_pending');
    if (!await loadSyncGroupLocalExpiry(tx, group.group_id)) throw new Error('sync_group_member_not_expired');
    // The source must itself be current; a computer is preferred over another phone.
    const coverage = await loadSyncGroupCoverage(tx, group.group_id);
    const members = await tx.query<SyncGroupMemberRow>(SYNC_GROUP_ACTIVE_MEMBERS_SQL, [group.group_id]);
    const sources = group.devices
      .filter(device => device.device_identity_key !== group.local_device_identity_key
        && isSyncGroupMemberCurrent(coverage, undefined,
          members.find(row => row.device_identity_key === device.device_identity_key)))
      .flatMap(device => reachable.filter(found => found.discovery.provider_device_id === syncWireDeviceId(device.device_identity_key))
        .map(found => ({ device, endpointUrl: found.endpointUrl })))
      .sort((a, b) => Number(isMobileSyncPlatform(a.device.platform)) - Number(isMobileSyncPlatform(b.device.platform)));
    const source = sources[0];
    if (!source) throw new Error('sync_group_current_peer_unavailable');
    await beginSyncGroupLocalAdoption(tx, { endpointUrl: source.endpointUrl, groupId: group.group_id,
      libraryEpoch: `adoption-${createCompanionUuid()}`, providerDeviceId: source.device.device_identity_key,
      providerDeviceName: source.device.device_name, providerPlatform: source.device.platform });
  }), { kind: 'business' });
}
