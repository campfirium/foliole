// Callers mock `../ipc/paths.js` and `./companionLanPayloads.js` from `desktopRuntime`.
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';

import { SYNC_GROUP_MERGE_TOMBSTONES_SQL } from '../../lib/core/sync/syncGroupMerge.js';
import { closeDatabaseConnection, getOpenDatabaseConnection } from '../database/connection.js';
import { waitForManagedSafetySnapshotSettlements } from '../database/managedSafetySnapshots.js';
import { initializeDatabase } from '../database/migrate.js';
import { drainDirtyNodeSyncVersions } from '../database/nodeSyncVersionDrain.js';
import type { RestorePeer } from '../database/requestSyncRestoreRecovery.testSupport.js';
import { desktopSyncGroupMergeStatements } from '../database/syncGroupMergeState.js';
import { saveDefaultLibraryHome } from '../ipc/libraryPathBootstrap.js';

import { desktopRuntime } from './syncDesktopRuntime.testSupport.js';

export const appDatabase = () => path.join(desktopRuntime.appRoot, 'Documents', 'Foliole', 'Data', 'foliole.db');

/** One process plays every desktop in turn; each starts on its own default library, like a separate machine. */
export function switchDesktop(appRoot: string, hostName: string) {
  // Applying synced objects on a desktop peer can reopen the process-wide connection for derived search work.
  closeDatabaseConnection();
  desktopRuntime.appRoot = appRoot;
  desktopRuntime.hostName = hostName;
  saveDefaultLibraryHome();
}

/** Waits for queued version writes first; one still pending would reopen the library and hold its files. */
export async function closeDesktopLibrary() {
  await drainDirtyNodeSyncVersions();
  closeDatabaseConnection();
  await waitForManagedSafetySnapshotSettlements();
  const reopened = getOpenDatabaseConnection();
  if (reopened) throw new Error(`library reopened after close: ${reopened.dbPath}`);
}

/** Run desktop production writes against one peer's library, as that desktop would after starting up. */
export async function asDesktop(peer: RestorePeer, edit: () => void | Promise<void>) {
  peer.sqlite.close();
  switchDesktop(path.join(peer.root, `app-${peer.id}`), `${peer.id}-host`);
  mkdirSync(path.dirname(appDatabase()), { recursive: true });
  copyFileSync(peer.file, appDatabase());
  initializeDatabase(undefined, { deferSearchIndex: true });
  try {
    await edit();
  } finally {
    await closeDesktopLibrary();
    copyFileSync(appDatabase(), peer.file);
    peer.sqlite = new Database(peer.file);
  }
}

/** What the join commit writes when a desktop keeps its own library and merges it into the group. */
export function mergeIntoGroup(joiner: RestorePeer, provider: RestorePeer, libraryEpoch = 'merge-epoch') {
  const adoption = { groupId: 'group', libraryEpoch, endpointUrl: 'http://provider.local',
    providerDeviceId: provider.deviceId, providerDeviceName: provider.id, providerPlatform: 'desktop' };
  const discardedNodeIds = joiner.sqlite.prepare(SYNC_GROUP_MERGE_TOMBSTONES_SQL).pluck().all() as string[];
  for (const statement of desktopSyncGroupMergeStatements({ adoption, keepOwnReadwiseSetup: false,
    committedAt: new Date().toISOString(), discardedNodeIds,
    conflictTitles: { root: 'Conflicts', kept: 'Group deleted', discarded: 'Local deleted', restored: 'Trash differs' } })) {
    joiner.sqlite.prepare(statement.sql).run(...statement.params as unknown[]);
  }
}
