import type { SyncGroupDevicePayload } from '../../platform/syncGroupContract.js';
import type { SyncGroupMemberStatePayload, SyncGroupRemovalDecisionPayload }
  from '../../platform/syncGroupMemberStateContract.js';
import { isMobileSyncPlatform } from '../../platform/syncSchedulingPlatform.js';

import type { DbPort } from './dbPort.js';
import { isSyncGroupMemberCurrent, loadSyncGroupCoverage } from './syncGroupCoverageStore.js';
import { loadSyncGroupLocalAdoption, SYNC_GROUP_LOCAL_ADOPTION_KEY,
  type SyncGroupLocalAdoption } from './syncGroupLocalAdoption.js';

type Device = Pick<SyncGroupDevicePayload, 'device_identity_key' | 'joined_at' | 'left_at' | 'state'>;
type Removal = Pick<SyncGroupRemovalDecisionPayload, 'decision_id' | 'target_device_identity_key' | 'superseded_at'>;

/**
 * The restore a device receiving a whole library may take note of: one its provider already holds, because that
 * library then includes it. Finishing settles what was noted, so a restore heard of from anyone else, or not yet
 * received by the provider, has to wait until ordinary sync reports it again.
 */
export function restoreHeardWhileAdopting(providerDeviceId: string | undefined, incoming: SyncGroupMemberStatePayload) {
  if (!providerDeviceId) return incoming.restore;
  return incoming.sender_device_identity_key === providerDeviceId && incoming.restore?.applied ? incoming.restore : null;
}

/** Records of an earlier membership do not count: the provider has joined again since. */
function providerDeparted(providerDeviceId: string, devices: readonly Device[], removals: readonly Removal[]) {
  const rows = devices.filter(device => device.device_identity_key === providerDeviceId);
  const joinedAt = rows.reduce((latest, row) => row.joined_at > latest ? row.joined_at : latest, '');
  const superseded = new Set(removals.filter(removal => removal.superseded_at).map(removal => removal.decision_id));
  return rows.some(row => row.state === 'left' && (row.left_at ?? '') >= joinedAt) ||
    removals.some(removal => removal.target_device_identity_key === providerDeviceId && !superseded.has(removal.decision_id));
}

/**
 * The provider left or was removed before this device had received its whole library, and it will never answer
 * again. Another current member that says so, or that this device meets after hearing it, takes its place; the
 * overwrite then starts over from that member's library. A phone does so only when the group has no computer left,
 * since it provides only while the app is open on it.
 *
 * The library epoch stays: no other member keeps a proof of a device that is still receiving.
 */
export async function replaceDepartedAdoptionProvider(db: DbPort, incoming: SyncGroupMemberStatePayload,
  endpointUrl: string): Promise<SyncGroupLocalAdoption | null> {
  const adoption = await loadSyncGroupLocalAdoption(db);
  const senderId = incoming.sender_device_identity_key;
  if (!adoption || adoption.groupId !== incoming.group_id || adoption.providerDeviceId === senderId ||
      incoming.adopting_from || incoming.restore?.applied === false) return null;
  const sender = incoming.devices.find(device => device.device_identity_key === senderId && device.state === 'active');
  if (!sender || !isSyncGroupMemberCurrent(await loadSyncGroupCoverage(db, adoption.groupId), incoming.coverage, sender)) {
    return null;
  }
  const known = await db.query<Device & Record<string, unknown>>(`SELECT device_identity_key, joined_at, left_at, state
    FROM sync_group_devices WHERE group_id = ? AND device_identity_key = ?`, [adoption.groupId, adoption.providerDeviceId]);
  const removals = await db.query<Removal & Record<string, unknown>>(`SELECT decision_id, target_device_identity_key,
    superseded_at FROM sync_group_removal_decisions WHERE group_id = ? AND target_device_identity_key = ?`,
  [adoption.groupId, adoption.providerDeviceId]);
  if (!providerDeparted(adoption.providerDeviceId, [...known, ...incoming.devices],
    [...removals, ...incoming.removals])) return null;
  if (isMobileSyncPlatform(sender.platform) && await listsAnotherComputer(db, adoption, incoming)) return null;
  const replaced: SyncGroupLocalAdoption = { ...adoption, endpointUrl, providerDeviceId: senderId,
    providerDeviceName: sender.device_name, providerPlatform: sender.platform };
  await db.run('UPDATE sync_group_metadata SET value = ?, updated_at = ? WHERE key = ?',
    [JSON.stringify(replaced), new Date().toISOString(), SYNC_GROUP_LOCAL_ADOPTION_KEY]);
  // What the departed provider had received says nothing about the library that is received instead.
  await db.run('DELETE FROM sync_group_restore_events WHERE group_id = ?', [adoption.groupId]);
  return replaced;
}

async function listsAnotherComputer(db: DbPort, adoption: SyncGroupLocalAdoption, incoming: SyncGroupMemberStatePayload) {
  const [local] = await db.query<{ id: string }>(`SELECT local_device_identity_key AS id FROM sync_group_local_state
    WHERE singleton_id = 1 AND group_id = ?`, [adoption.groupId]);
  const removed = new Set(incoming.removals.filter(removal => !removal.superseded_at)
    .map(removal => removal.target_device_identity_key));
  return incoming.devices.some(device => device.state === 'active' && !isMobileSyncPlatform(device.platform) &&
    device.device_identity_key !== local?.id && device.device_identity_key !== adoption.providerDeviceId &&
    !removed.has(device.device_identity_key));
}
