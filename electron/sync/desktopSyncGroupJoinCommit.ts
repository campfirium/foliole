import { randomUUID } from 'node:crypto';

import { syncGroupMergeConflictTitles } from '../../lib/core/localization/syncGroupMergeConflictTitles.js';
import { SYNC_GROUP_LOCAL_ADOPTION_KEY, type SyncGroupLocalAdoption } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { SYNC_GROUP_MERGE_TOMBSTONES_SQL } from '../../lib/core/sync/syncGroupMerge.js';
import type { SyncGroupJoinGroupInfo } from '../../lib/platform/syncGroupJoinContract.js';
import { parseSyncGroupJoinMode } from '../../lib/platform/syncGroupJoinMode.js';
import { verifySyncGroupJoinProvider } from '../../lib/platform/syncGroupJoinProviderDevice.js';
import type { SyncGroupRestoreEvent } from '../../lib/platform/syncGroupRestoreContract.js';
import { openDatabaseConnection } from '../database/connection.js';
import { publishBackupRestoreEvent } from '../database/syncGroupBackupRestore.js';
import { desktopSyncGroupMergeStatements } from '../database/syncGroupMergeState.js';
import { joinDesktopSyncGroup } from '../database/syncGroupStore.js';
import { loadDesktopDeviceIdentity } from '../deviceAnchorStore.js';

import { resolveDesktopHostName, resolveDesktopPlatformLabel } from './companionLanPayloads.js';
import { saveDesktopSyncGroupPendingJoin, type DesktopSyncGroupPendingJoin } from './desktopSyncGroupJoinState.js';
import type { DesktopSyncGroupPeer } from './desktopSyncGroupRoutes.js';

export async function commitDesktopSyncGroupJoin(pending: DesktopSyncGroupPendingJoin, info: SyncGroupJoinGroupInfo,
  { keepOwnReadwiseSetup = false, restoreBaseline }: {
    keepOwnReadwiseSetup?: boolean; restoreBaseline?: SyncGroupRestoreEvent | null | undefined;
  } = {}) {
  const mode = parseSyncGroupJoinMode(pending.mode);
  const provider = verifySyncGroupJoinProvider(info, pending.candidate.provider_device_id);
  const source: JoinSource = { endpointUrl: pending.candidate.endpoint_url, providerDeviceId: provider.device.identity_key,
    providerDeviceName: provider.deviceName, providerPlatform: provider.platform };
  const connection = openDatabaseConnection();
  const { identity } = await loadDesktopDeviceIdentity({ groupId: info.group_id, libraryPath: connection.dbPath });
  const group = connection.driver.transaction((tx) => {
    const joined = joinDesktopSyncGroup({ device: identity, deviceName: resolveDesktopHostName(),
      displayName: info.display_name, platform: resolveDesktopPlatformLabel(), workgroupKey: info.workgroup_key });
    if (mode === 'overwrite') publishBackupRestoreEvent(tx, {
      group_id: joined.group_id, restore_id: `restore-${randomUUID()}`,
      restored_at: new Date().toISOString(), source_device_identity_key: joined.local_device_identity_key
    });
    if (mode === 'merge') {
      const discardedNodeIds = tx.queryAll<{ node_id: string }>(SYNC_GROUP_MERGE_TOMBSTONES_SQL)
        .map((row) => row.node_id);
      const committedAt = new Date().toISOString();
      for (const statement of desktopSyncGroupMergeStatements({ discardedNodeIds, committedAt, keepOwnReadwiseSetup, restoreBaseline,
        conflictTitles: syncGroupMergeConflictTitles(pending.locale),
        adoption: adoptionFor(source, info.group_id, `merge-${randomUUID()}`) })) {
        tx.execute(statement.sql, statement.params);
      }
    }
    if (mode === 'use-group') {
      tx.execute('DELETE FROM sync_group_restore_events WHERE group_id = ?', [info.group_id]);
      tx.execute('DELETE FROM node_version_local_source_revisions');
      const libraryEpoch = `adoption-${randomUUID()}`;
      tx.execute(`INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [SYNC_GROUP_LOCAL_ADOPTION_KEY, JSON.stringify(adoptionFor(source, info.group_id, libraryEpoch)),
        new Date().toISOString()]);
      tx.execute('UPDATE node_version_local_proof_state SET library_epoch = ?, proof_revision = 0 WHERE singleton_id = 1',
        [libraryEpoch]);
    }
    return joined;
  });
  saveDesktopSyncGroupPendingJoin(null);
  return {
    endpoint_url: pending.candidate.endpoint_url, group_id: info.group_id,
    local_device_id: group.local_device_identity_key, peer_device_id: source.providerDeviceId,
    peer_device_name: source.providerDeviceName, peer_platform: source.providerPlatform
  } satisfies DesktopSyncGroupPeer;
}

type JoinSource = Pick<SyncGroupLocalAdoption,
  'endpointUrl' | 'providerDeviceId' | 'providerDeviceName' | 'providerPlatform'>;

function adoptionFor(source: JoinSource, groupId: string, libraryEpoch: string): SyncGroupLocalAdoption {
  return { libraryEpoch, groupId, ...source };
}
