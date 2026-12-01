import { forgetDepartedExternalFoldersWithDbPort } from '../../../../../lib/core/database/externalFolderRetirement';
import { syncGroupMergeConflictTitles } from '../../../../../lib/core/localization/syncGroupMergeConflictTitles';
import type { DbPort, DbRow } from '../../../../../lib/core/sync/dbPort';
import { beginSyncGroupLocalAdoption, SYNC_GROUP_LOCAL_ADOPTION_KEY, type SyncGroupLocalAdoption } from '../../../../../lib/core/sync/syncGroupLocalAdoption';
import { SYNC_GROUP_MERGE_TOMBSTONES_SQL, syncGroupMergeStatements } from '../../../../../lib/core/sync/syncGroupMerge';
import { rekeyReadwiseBeforeMerge } from '../../../../../lib/core/sync/syncGroupMergeReadwiseRekey';
import type { ReadwiseRekeyTable } from '../../../../../lib/core/sync/syncGroupMergeReadwiseTable';
import { SYNC_GROUP_OVERWRITE_PROGRESS_KEY } from '../../../../../lib/core/sync/syncGroupOverwriteProgress';
import { publishSyncGroupRestoreEvent } from '../../../../../lib/core/sync/syncGroupRestorePublication';
import { SYNC_GROUP_UNKNOWN_JOINED_AT, type SyncGroupLibraryFacts, type SyncGroupPayload } from '../../../../../lib/platform/syncGroupContract';
import { parseSyncGroupJoinMode, type SyncGroupJoinMode } from '../../../../../lib/platform/syncGroupJoinMode';
import { syncGroupRemovingEntries, syncGroupDisplayDeviceNames } from '../../../../../lib/platform/syncGroupRemovalModel';
import type { SyncGroupRestoreEvent } from '../../../../../lib/platform/syncGroupRestoreContract';
import type { SyncGroupDeviceIdentity } from '../../../../../lib/platform/syncGroupUnifiedContract';
import { getStoredAppLocale } from '../../../localization/appLanguage';
import { createCompanionUuid } from '../../companionUuid';
import { getIosCompanionDatabaseOwner } from '../runtime/iosCompanionDatabaseBootstrap';

import { loadDevices, loadRemovals } from './syncGroupMemberStateReads';

function owner() { return getIosCompanionDatabaseOwner(); }

export function loadCompanionSyncGroup() {
  return owner().read(loadGroup);
}

export function loadCompanionSyncGroupWorkgroupKey() {
  return owner().read(async (db) => {
    const row = (await db.query<DbRow>(
      `SELECT g.workgroup_key FROM sync_groups g JOIN sync_group_local_state l ON l.group_id = g.group_id
       WHERE l.singleton_id = 1 AND l.state = 'active' LIMIT 1`
    ))[0];
    return text(row?.workgroup_key);
  });
}

export function loadCompanionSyncGroupLibraryFacts(): Promise<SyncGroupLibraryFacts> {
  return owner().read(async (db) => ({
    attachment_count: await count(db, 'attachments'),
    content_blob_count: await count(db, 'content_blobs'),
    node_count: await count(db, 'nodes'),
    review_log_count: await count(db, 'review_log')
  }));
}

/** A phone starts a group of its own: itself as the only device, named after this device. */
export function createCompanionSyncGroup(args: {
  device: SyncGroupDeviceIdentity;
  deviceName: string;
  platform: string;
  workgroupKey: string;
}) {
  return owner().runWriter((db) => db.transaction(async (tx) => {
    if (await loadGroup(tx)) throw new Error('sync_group_identity_mismatch');
    const now = new Date().toISOString();
    await tx.run(
      `INSERT INTO sync_groups (group_id, display_name, workgroup_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [args.device.group_id, args.deviceName, args.workgroupKey, now, now]
    );
    await saveJoiningDevice(tx, args.device, args.deviceName, args.platform, now);
    await saveLocalMembership(tx, args.device, now);
    return (await loadGroup(tx))!;
  }), { kind: 'business' });
}

export function joinCompanionSyncGroup(args: {
  mode: SyncGroupJoinMode;
  endpointUrl?: string;
  device: SyncGroupDeviceIdentity;
  deviceName: string;
  displayName: string;
  platform: string;
  provider: {
    device: SyncGroupDeviceIdentity;
    deviceName: string;
    platform: string;
  };
  workgroupKey: string;
  readwiseRekey?: ReadwiseRekeyTable | null;
  restoreBaseline?: SyncGroupRestoreEvent | null | undefined;
}) {
  return owner().runWriter((db) => db.transaction(async (tx) => {
    const mode = parseSyncGroupJoinMode(args.mode);
    if (await loadGroup(tx)) throw new Error('sync_group_identity_mismatch');
    const now = new Date().toISOString();
    await tx.run(
      `INSERT INTO sync_groups (group_id, display_name, workgroup_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(group_id) DO UPDATE SET display_name = excluded.display_name,
         workgroup_key = excluded.workgroup_key, updated_at = excluded.updated_at`,
      [args.device.group_id, args.displayName, args.workgroupKey, now, now]
    );
    await saveJoiningDevice(tx, args.device, args.deviceName, args.platform, now);
    if (args.provider.device.group_id !== args.device.group_id
        || args.provider.device.identity_key === args.device.identity_key) {
      throw new Error('sync_group_provider_identity_invalid');
    }
    // The provider dates its own membership; this device's clock may be ahead of it.
    await saveDevice(
      tx, args.provider.device, args.provider.deviceName, args.provider.platform, now, SYNC_GROUP_UNKNOWN_JOINED_AT
    );
    await saveLocalMembership(tx, args.device, now);
    if (mode === 'overwrite') await publishSyncGroupRestoreEvent(tx, {
      group_id: args.device.group_id, restore_id: `restore-${createCompanionUuid()}`,
      restored_at: now, source_device_identity_key: args.device.identity_key
    });
    if (mode !== 'overwrite') {
      if (!args.endpointUrl) throw new Error('sync_group_endpoint_required');
      const adoption = { endpointUrl: args.endpointUrl, groupId: args.device.group_id,
        libraryEpoch: `${mode === 'merge' ? 'merge' : 'adoption'}-${createCompanionUuid()}`,
        providerDeviceId: args.provider.device.identity_key,
        providerDeviceName: args.provider.deviceName, providerPlatform: args.provider.platform };
      if (mode === 'use-group') await beginSyncGroupLocalAdoption(tx, adoption);
      else {
        if (args.readwiseRekey) await rekeyReadwiseBeforeMerge(tx, args.readwiseRekey, { index: false });
        await beginSyncGroupMerge(tx, adoption, now, args.restoreBaseline);
      }
    }
    return (await loadGroup(tx))!;
  }), { kind: 'business' });
}

async function saveLocalMembership(tx: DbPort, device: SyncGroupDeviceIdentity, now: string) {
  await tx.run(
    `INSERT INTO sync_group_local_state
     (singleton_id, group_id, local_device_identity_key, state, updated_at)
     VALUES (1, ?, ?, 'active', ?)`,
    [device.group_id, device.identity_key, now]
  );
}

async function beginSyncGroupMerge(tx: DbPort, adoption: SyncGroupLocalAdoption, committedAt: string,
  restoreBaseline: SyncGroupRestoreEvent | null | undefined) {
  const discardedNodeIds = (await tx.query<{ node_id: string }>(SYNC_GROUP_MERGE_TOMBSTONES_SQL))
    .map((row) => row.node_id);
  const conflictTitles = syncGroupMergeConflictTitles(getStoredAppLocale());
  for (const statement of syncGroupMergeStatements({
    adoption, committedAt, discardedNodeIds, conflictTitles, restoreBaseline
  })) {
    await tx.run(statement.sql, statement.params);
  }
}

export function leaveCompanionSyncGroupDevice() {
  return owner().runWriter((db) => db.transaction(async (tx) => {
    const group = await loadGroup(tx);
    if (!group) {
      await tx.run('DELETE FROM sync_group_metadata WHERE key IN (?, ?)',
        [SYNC_GROUP_LOCAL_ADOPTION_KEY, SYNC_GROUP_OVERWRITE_PROGRESS_KEY]);
      return;
    }
    const now = new Date().toISOString();
    await forgetDepartedExternalFoldersWithDbPort(tx, group.group_id, now);
    await tx.run(
      `UPDATE sync_group_devices SET state = 'left', left_at = ?, updated_at = ?
       WHERE group_id = ? AND device_identity_key = ?`,
      [now, now, group.group_id, group.local_device_identity_key]
    );
    await tx.run('DELETE FROM sync_group_local_state WHERE singleton_id = 1');
    await tx.run('DELETE FROM sync_group_metadata');
    await tx.run('DELETE FROM sync_group_nonce_ledger');
  }), { kind: 'business' });
}

async function loadGroup(db: DbPort): Promise<SyncGroupPayload | null> {
  const row = (await db.query<DbRow>(
    `SELECT g.group_id, g.display_name, g.created_at, l.local_device_identity_key
     FROM sync_groups g JOIN sync_group_local_state l ON l.group_id = g.group_id
     WHERE l.singleton_id = 1 AND l.state = 'active' LIMIT 1`
  ))[0];
  if (!text(row?.group_id)) return null;
  const devices = await loadDevices(db, String(row!.group_id));
  const removals = await loadRemovals(db, String(row!.group_id));
  return {
    device_display_names: syncGroupDisplayDeviceNames(devices, removals),
    removing_devices: syncGroupRemovingEntries(devices, removals),
    created_at: String(row!.created_at),
    devices: devices.filter(device => device.state === 'active'),
    display_name: String(row!.display_name),
    group_id: String(row!.group_id),
    local_device_identity_key: String(row!.local_device_identity_key)
  };
}

async function saveDevice(
  db: DbPort,
  device: SyncGroupDeviceIdentity,
  deviceName: string,
  platform: string,
  now: string,
  joinedAt: string
) {
  await db.run(`UPDATE sync_group_removal_decisions SET superseded_at = ?
    WHERE group_id = ? AND target_device_identity_key = ? AND superseded_at IS NULL`,
  [now, device.group_id, device.identity_key]);
  await db.run(
    `INSERT INTO sync_group_devices (
      group_id, device_identity_key, device_anchor, canonical_library_path, device_name,
      platform, state, joined_at, left_at, last_seen_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, NULL, ?, ?)
    ON CONFLICT(group_id, device_identity_key) DO UPDATE SET
      device_name = excluded.device_name, platform = excluded.platform, state = 'active',
      left_at = NULL, last_seen_at = excluded.last_seen_at, updated_at = excluded.updated_at`,
    [device.group_id, device.identity_key, device.device_anchor, device.canonical_library_path,
      deviceName, platform, joinedAt, now, now]
  );
}

/** This join starts a new membership for this device, also over a row an earlier one left. */
async function saveJoiningDevice(
  db: DbPort,
  device: SyncGroupDeviceIdentity,
  deviceName: string,
  platform: string,
  now: string
) {
  await saveDevice(db, device, deviceName, platform, now, now);
  await db.run('UPDATE sync_group_devices SET joined_at = ? WHERE group_id = ? AND device_identity_key = ?',
    [now, device.group_id, device.identity_key]);
}

async function count(db: DbPort, table: string) {
  const row = (await db.query<DbRow>(`SELECT COUNT(*) AS value FROM ${table}`))[0];
  return Number(row?.value ?? 0);
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
