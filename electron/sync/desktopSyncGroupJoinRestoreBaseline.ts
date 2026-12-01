import { loadSyncGroupRestoreBaselineNotice, parseSyncGroupRestoreBaselineNotice }
  from '../../lib/core/sync/syncGroupMergeRestoreBaseline.js';
import type { SyncGroupJoinAcceptance } from '../../lib/platform/syncGroupJoinContract.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';

import { decryptDesktopSyncGroupJoinInfo } from './desktopSyncGroupJoinCrypto.js';

/** What an approving computer sends along so a merging join knows which restores are already behind it. */
export async function readDesktopRestoreBaselineNotice() {
  return runWithDatabaseConnectionOwner(() =>
    loadSyncGroupRestoreBaselineNotice(createBetterSqliteDbPort(openDatabaseConnection().sqlite)));
}

export async function decryptDesktopRestoreBaseline(
  privateKey: Parameters<typeof decryptDesktopSyncGroupJoinInfo>[0], acceptance: SyncGroupJoinAcceptance
) {
  if (!acceptance.encrypted_restore_baseline) return undefined;
  return parseSyncGroupRestoreBaselineNotice(
    await decryptDesktopSyncGroupJoinInfo(privateKey, acceptance.encrypted_restore_baseline));
}
