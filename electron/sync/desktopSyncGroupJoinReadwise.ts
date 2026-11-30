import { rekeyReadwiseBeforeMerge } from '../../lib/core/sync/syncGroupMergeReadwiseRekey.js';
import { isReadwiseUnconfiguredNotice, loadReadwiseJoinNotice,
  parseReadwiseRekeyTable } from '../../lib/core/sync/syncGroupMergeReadwiseTable.js';
import type { SyncGroupJoinAcceptance } from '../../lib/platform/syncGroupJoinContract.js';
import { currentLibraryScope } from '../database/attachmentResourceDescription.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';

import { decryptDesktopSyncGroupJoinInfo } from './desktopSyncGroupJoinCrypto.js';
import { notifyWorkspaceSyncApplied } from './workspaceSyncAppliedEvents.js';

/** What an approving computer sends along so a merging join can name Readwise content as the group does. */
export async function readDesktopReadwiseRekeyTable() {
  return runWithDatabaseConnectionOwner(() =>
    loadReadwiseJoinNotice(createBetterSqliteDbPort(openDatabaseConnection().sqlite)));
}

/**
 * Runs before the join commit. An approving device that sends no table leaves the content as it is. Reports
 * whether the group never set up Readwise, so the commit keeps this library's setup.
 */
export async function applyDesktopReadwiseRekey(
  privateKey: Parameters<typeof decryptDesktopSyncGroupJoinInfo>[0], acceptance: SyncGroupJoinAcceptance
) {
  if (!acceptance.encrypted_readwise_rekey) return { groupUnconfigured: false };
  const notice = await decryptDesktopSyncGroupJoinInfo(privateKey, acceptance.encrypted_readwise_rekey);
  const table = parseReadwiseRekeyTable(notice);
  if (!table) return { groupUnconfigured: isReadwiseUnconfiguredNotice(notice) };
  const renamed = await runWithDatabaseConnectionOwner(() => createBetterSqliteDbPort(openDatabaseConnection().sqlite)
    .transaction((tx) => rekeyReadwiseBeforeMerge(tx, table, { index: true })));
  if (renamed.length) notifyWorkspaceSyncApplied({ workspaceScope: { kind: 'full' },
    libraryScope: currentLibraryScope(), appliedNodeIds: renamed, appliedObjectIds: [], appliedReviewOpIds: [] });
  return { groupUnconfigured: false };
}
