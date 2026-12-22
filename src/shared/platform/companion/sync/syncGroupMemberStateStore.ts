import type { DbPort, DbRow } from '../../../../../lib/core/sync/dbPort';
import { restoreHeardWhileAdopting } from '../../../../../lib/core/sync/syncGroupAdoptionSource';
import { loadSyncGroupCoverage, loadSyncGroupLocalExpiry, mergeIncomingSyncGroupCoverage,
  syncGroupMembersCurrent } from '../../../../../lib/core/sync/syncGroupCoverageStore';
import { selfReportsDeparture } from '../../../../../lib/core/sync/syncGroupDepartureNotice';
import { mergedSyncGroupDeviceMembership, supersededRemovalStatements,
  SYNC_GROUP_DEVICE_MEMBERSHIP_UPDATE_SQL } from '../../../../../lib/core/sync/syncGroupDeviceMembership';
import { completedSyncGroupAdoptionSource, loadSyncGroupLocalAdoption, syncGroupPeerAdoptionKey, SYNC_GROUP_COMPLETED_ADOPTION_KEY } from '../../../../../lib/core/sync/syncGroupLocalAdoption';
import {
  loadLatestSyncGroupRestoreEvent,
  receiveSyncGroupRestoreEvent
} from '../../../../../lib/core/sync/syncGroupRestoreEvents';
import type { SyncGroupDevicePayload } from '../../../../../lib/platform/syncGroupContract';
import type {
  SyncGroupMemberStatePayload,
  SyncGroupRemovalDecisionPayload
} from '../../../../../lib/platform/syncGroupMemberStateContract';
import { SYNC_GROUP_MEMBER_STATE_CONTRACT_VERSION } from '../../../../../lib/platform/syncGroupMemberStateContract';
import {
  createSyncGroupDeviceIdentity,
  devicePathFlavorFromCanonicalLibraryPath
} from '../../../../../lib/platform/syncGroupUnifiedContract';
import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../../../../lib/platform/syncProtocolContract';
import { runCompanionSyncWriterTask } from '../../companionSyncWriterQueue';
import { getCompanionReadingScope } from '../reading/companionReadingScope';
import { getIosCompanionDatabaseOwner } from '../runtime/iosCompanionDatabaseBootstrap';

import { loadVisibleCompanionExternalFolderIds, publishCompanionExternalVisibilityChanged } from './companionExternalVisibility';
import { assertCompanionPeerProofFresh, loadCompanionLocalNodeProof } from './nodeVersionCompanionPeerProof';
import { assertIncomingProtocolCompatible, canMergeRestoreSourceMembers, companionMemberStateReady } from './syncGroupMemberStateGuards.js';
import { loadDevices, loadRemovals, completeEligibleRemovals } from './syncGroupMemberStateReads';
import { settleUnreceivableCompanionSyncGroupRestore } from './syncGroupRestoreSettlement';

type Context = { groupId: string; localDeviceId: string };

export function loadCompanionSyncGroupMemberState() {
  return getIosCompanionDatabaseOwner().read(async (db) => {
    const context = await loadContext(db);
    if (!context) throw new Error('sync_group_not_available');
    return loadState(db, context);
  });
}

/** The device whose whole-group restore this phone has yet to receive; only that device can supply it. */
export function loadCompanionPendingRestoreSource(groupId: string) {
  return getIosCompanionDatabaseOwner().read(async (db) => {
    if (await loadSyncGroupLocalAdoption(db)) return null;
    const restore = await loadLatestSyncGroupRestoreEvent(db, groupId);
    return restore && !restore.applied ? restore.event.source_device_identity_key : null;
  });
}

export async function applyCompanionSyncGroupMemberState(
  incoming: SyncGroupMemberStatePayload,
  authenticatedDeviceId: string
) {
  assertIncomingProtocolCompatible(incoming);
  return runCompanionSyncWriterTask(async () => {
    const scope = getCompanionReadingScope();
    const { visibleBefore, visibleAfter, ...result } = await getIosCompanionDatabaseOwner().runWriter(
      db => db.transaction(tx => applyMemberState(tx, incoming, authenticatedDeviceId)), { kind: 'business' }
    );
    publishCompanionExternalVisibilityChanged(visibleBefore, visibleAfter, scope);
    return result;
  });
}

async function applyMemberState(tx: DbPort, incoming: SyncGroupMemberStatePayload, authenticatedDeviceId: string) {
  const context = await loadContext(tx);
  if (!context || incoming.group_id !== context.groupId ||
      incoming.sender_device_identity_key !== authenticatedDeviceId) {
    throw new Error('sync_group_member_state_identity_mismatch');
  }
  const visibleBefore = await loadVisibleCompanionExternalFolderIds(tx);
  const peerAdoptionKey = syncGroupPeerAdoptionKey(context.groupId, authenticatedDeviceId);
  if (incoming.adopting_from === context.localDeviceId) await tx.run(
    `INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, 'true', ?)
     ON CONFLICT(key) DO UPDATE SET value = 'true', updated_at = excluded.updated_at`,
    [peerAdoptionKey, new Date().toISOString()]);
  else await tx.run('DELETE FROM sync_group_metadata WHERE key = ?', [peerAdoptionKey]);
  let localRestore = await loadLatestSyncGroupRestoreEvent(tx, context.groupId);
  const adoption = await loadSyncGroupLocalAdoption(tx);
  const heardRestore = restoreHeardWhileAdopting(adoption?.providerDeviceId, incoming);
  if (heardRestore) localRestore = await receiveSyncGroupRestoreEvent(tx, heardRestore.event);
  localRestore = await settleUnreceivableCompanionSyncGroupRestore(tx, localRestore, incoming);
  if (!adoption) await mergeIncomingSyncGroupCoverage(tx, context.groupId, incoming.coverage);
  const normalSyncReady = companionMemberStateReady(incoming, adoption, localRestore, context.localDeviceId) &&
    (adoption ? true : incoming.adopting_from === context.localDeviceId ? !await loadSyncGroupLocalExpiry(tx, context.groupId)
      : await syncGroupMembersCurrent(tx, context.groupId, authenticatedDeviceId, incoming.coverage, incoming.devices));
  if (!normalSyncReady) {
    if (!adoption && await canMergeRestoreSourceMembers(tx, incoming, localRestore, context.localDeviceId)) {
      await mergeMemberMetadata(tx, incoming, context.localDeviceId);
    } else if (!adoption) {
      for (const statement of supersededRemovalStatements(context.groupId, authenticatedDeviceId, incoming.removals)) {
        await tx.run(statement.sql, statement.params);
      }
      await mergeDepartingSender(tx, incoming, context.localDeviceId);
    }
    return loadMemberStateResult(tx, context, visibleBefore, false, false);
  }
  if (!adoption && incoming.adopting_from !== context.localDeviceId) {
    await assertCompanionPeerProofFresh(tx, incoming, context.localDeviceId);
  }
  if (incoming.adopting_from === context.localDeviceId) {
    await tx.run('DELETE FROM node_version_device_revisions WHERE group_id = ? AND device_identity_key = ?',
      [incoming.group_id, authenticatedDeviceId]);
  }
  await mergeMemberMetadata(tx, incoming, context.localDeviceId);
  const now = new Date().toISOString();
  let localExited = false;
  for (const removal of await loadRemovals(tx, incoming.group_id)) {
    if (removal.superseded_at) continue;
    const targetsLocal = removal.target_device_identity_key === context.localDeviceId;
    await persistRemovalConfirmation(tx, incoming.group_id, removal.decision_id, context.localDeviceId,
      targetsLocal ? 'target_exit' : 'enforced', now);
    if (targetsLocal) {
      await persistLocalExit(tx, context, now);
      localExited = true;
    }
  }
  await completeEligibleRemovals(tx, context.groupId, now);
  return loadMemberStateResult(tx, context, visibleBefore, localExited, true);
}

async function loadMemberStateResult(db: DbPort, context: Context, visibleBefore: Set<string>,
  localExited: boolean, normalSyncReady: boolean) {
  const state = await loadState(db, context);
  const visibleAfter = await loadVisibleCompanionExternalFolderIds(db);
  return { visibleBefore, visibleAfter, local_exited: localExited, normal_sync_ready: normalSyncReady, state };
}

export async function isCompanionSyncGroupDeviceBlocked(groupId: string, deviceId: string) {
  return getIosCompanionDatabaseOwner().read(async (db) => Boolean((await db.query<DbRow>(
    `SELECT 1 AS blocked FROM sync_group_removal_decisions
     WHERE group_id = ? AND target_device_identity_key = ? AND superseded_at IS NULL LIMIT 1`,
    [groupId, deviceId]
  ))[0]));
}

async function mergeMemberMetadata(db: DbPort, incoming: SyncGroupMemberStatePayload, localId: string) {
  for (const removal of incoming.removals) await mergeRemoval(db, incoming.group_id, removal);
  for (const device of incoming.devices) await mergeDevice(db, incoming.group_id, device, incoming.sender_device_identity_key, localId, incoming.removals);
}

async function mergeDepartingSender(db: DbPort, incoming: SyncGroupMemberStatePayload, localId: string) {
  const senderId = incoming.sender_device_identity_key;
  const own = incoming.devices.find(device => device.device_identity_key === senderId);
  const [existing] = await db.query<DbRow & Pick<SyncGroupDevicePayload, 'joined_at'>>(
    'SELECT joined_at FROM sync_group_devices WHERE group_id = ? AND device_identity_key = ?',
    [incoming.group_id, senderId]);
  if (own && selfReportsDeparture(existing, own)) {
    await mergeDevice(db, incoming.group_id, own, senderId, localId, []);
  }
}

async function loadContext(db: DbPort): Promise<Context | null> {
  const row = (await db.query<DbRow>(`SELECT group_id, local_device_identity_key
    FROM sync_group_local_state WHERE singleton_id = 1 AND state = 'active'`))[0];
  return row ? { groupId: String(row.group_id), localDeviceId: String(row.local_device_identity_key) } : null;
}

async function loadState(db: DbPort, context: Context): Promise<SyncGroupMemberStatePayload> {
  const proof = await loadCompanionLocalNodeProof(db);
  const adoption = await loadSyncGroupLocalAdoption(db);
  const [completed] = await db.query<{ value: string }>('SELECT value FROM sync_group_metadata WHERE key = ?',
    [SYNC_GROUP_COMPLETED_ADOPTION_KEY]);
  const adoptedFrom = !adoption && completedSyncGroupAdoptionSource(completed?.value, context.groupId, proof.library_epoch);
  return {
    contract_version: SYNC_GROUP_MEMBER_STATE_CONTRACT_VERSION,
    protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR,
    ...(adoption ? { adopting_from: adoption.providerDeviceId } : {}),
    ...(adoptedFrom ? { adopted_from: adoptedFrom } : {}),
    ...(adoption ? {} : { coverage: await loadSyncGroupCoverage(db, context.groupId) }),
    devices: await loadDevices(db, context.groupId),
    group_id: context.groupId,
    library_epoch: proof.library_epoch,
    proof_revision: proof.proof_revision,
    source_proof_revisions: proof.source_proof_revisions,
    removals: await loadRemovals(db, context.groupId),
    restore: adoption ? null : await loadLatestSyncGroupRestoreEvent(db, context.groupId),
    sender_device_identity_key: context.localDeviceId
  };
}

async function mergeRemoval(db: DbPort, groupId: string, removal: SyncGroupRemovalDecisionPayload) {
  if (!removal || typeof removal.decision_id !== 'string' ||
      typeof removal.target_device_identity_key !== 'string' ||
      typeof removal.initiated_by_device_identity_key !== 'string' || !Array.isArray(removal.confirmations)) {
    throw new Error('sync_group_member_state_invalid');
  }
  await db.run(`INSERT INTO sync_group_removal_decisions
    (group_id, decision_id, target_device_identity_key, initiated_by_device_identity_key,
     created_at, completed_at, superseded_at) VALUES (?, ?, ?, ?, ?, NULL, ?)
    ON CONFLICT(group_id, decision_id) DO UPDATE SET
      superseded_at = COALESCE(sync_group_removal_decisions.superseded_at, excluded.superseded_at)`,
  [groupId, removal.decision_id, removal.target_device_identity_key,
    removal.initiated_by_device_identity_key, removal.created_at, removal.superseded_at]);
  const saved = (await db.query<DbRow>(`SELECT target_device_identity_key, initiated_by_device_identity_key
    FROM sync_group_removal_decisions WHERE group_id = ? AND decision_id = ?`,
  [groupId, removal.decision_id]))[0];
  if (saved?.target_device_identity_key !== removal.target_device_identity_key ||
      saved.initiated_by_device_identity_key !== removal.initiated_by_device_identity_key) {
    throw new Error('sync_group_removal_decision_mismatch');
  }
  for (const item of removal.confirmations) {
    await persistRemovalConfirmation(db, groupId, removal.decision_id, item.confirming_device_identity_key,
      item.kind, item.confirmed_at);
  }
}

async function mergeDevice(db: DbPort, groupId: string, device: SyncGroupDevicePayload, senderId: string, localId: string,
  incomingRemovals: SyncGroupRemovalDecisionPayload[]) {
  if (!device || device.contract_version !== 1 || typeof device.device_identity_key !== 'string') {
    throw new Error('sync_group_member_state_invalid');
  }
  const identity = createSyncGroupDeviceIdentity({
    device_anchor: device.device_anchor, group_id: groupId,
    library_path: device.canonical_library_path,
    path_flavor: devicePathFlavorFromCanonicalLibraryPath(device.canonical_library_path)
  });
  if (identity.identity_key !== device.device_identity_key) {
    throw new Error('sync_group_device_identity_mismatch');
  }
  const existing = (await db.query<DbRow & Pick<SyncGroupDevicePayload, 'joined_at' | 'left_at' | 'state'>>(`SELECT
    device_anchor, canonical_library_path, state, joined_at, left_at
    FROM sync_group_devices WHERE group_id = ? AND device_identity_key = ?`,
  [groupId, device.device_identity_key]))[0];
  if (existing && (existing.device_anchor !== device.device_anchor ||
      existing.canonical_library_path !== device.canonical_library_path)) {
    throw new Error('sync_group_device_identity_mismatch');
  }
  const deviceBlocked = await hasActiveRemoval(db, groupId, device.device_identity_key);
  const removalSupersededAt = await latestSupersededRemovalAt(db, groupId, device.device_identity_key);
  const staleRemoval = !deviceBlocked && incomingRemovals.some(removal => !removal.superseded_at &&
    removal.target_device_identity_key === device.device_identity_key);
  const { state, joinedAt } = mergedSyncGroupDeviceMembership({ existing, incoming: device, blocked: deviceBlocked,
    staleRemoval, isSelfReport: device.device_identity_key === senderId,
    isLocal: device.device_identity_key === localId, removalSupersededAt });
  await db.run(`INSERT INTO sync_group_devices (group_id, device_identity_key, device_anchor,
    canonical_library_path, device_name, platform, state, joined_at, left_at, last_seen_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(group_id, device_identity_key) DO UPDATE SET
      device_name = excluded.device_name, platform = excluded.platform,
      ${SYNC_GROUP_DEVICE_MEMBERSHIP_UPDATE_SQL},
      last_seen_at = COALESCE(excluded.last_seen_at, sync_group_devices.last_seen_at)`,
  [groupId, device.device_identity_key, device.device_anchor, device.canonical_library_path,
    device.device_name, device.platform, state, joinedAt, device.left_at,
    device.last_seen_at, device.updated_at]);
}

async function persistRemovalConfirmation(db: DbPort, groupId: string, decisionId: string, deviceId: string,
  kind: 'enforced' | 'target_exit', confirmedAt: string) {
  await db.run(`INSERT OR IGNORE INTO sync_group_removal_confirmations
    (group_id, decision_id, confirming_device_identity_key, kind, confirmed_at) VALUES (?, ?, ?, ?, ?)`,
  [groupId, decisionId, deviceId, kind, confirmedAt]);
}

async function persistLocalExit(db: DbPort, context: Context, now: string) {
  await db.run(`UPDATE sync_group_devices SET state = 'left', left_at = ?, updated_at = ?
    WHERE group_id = ? AND device_identity_key = ?`, [now, now, context.groupId, context.localDeviceId]);
  await db.run('DELETE FROM sync_group_local_state WHERE singleton_id = 1');
  await db.run('DELETE FROM sync_group_metadata');


  await db.run('DELETE FROM sync_group_nonce_ledger');
}

async function hasActiveRemoval(db: DbPort, groupId: string, deviceId: string) {
  return Boolean((await db.query<DbRow>(`SELECT 1 AS value FROM sync_group_removal_decisions
    WHERE group_id = ? AND target_device_identity_key = ? AND superseded_at IS NULL LIMIT 1`,
  [groupId, deviceId]))[0]);
}

async function latestSupersededRemovalAt(db: DbPort, groupId: string, deviceId: string) {
  return (await db.query<DbRow & { value: string | null }>(`SELECT MAX(superseded_at) AS value
    FROM sync_group_removal_decisions WHERE group_id = ? AND target_device_identity_key = ?`,
  [groupId, deviceId]))[0]?.value ?? null;
}
