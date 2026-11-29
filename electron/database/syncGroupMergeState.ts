import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { SYNC_GROUP_MERGE_SETTLE_SQL, SYNC_GROUP_MERGE_UNSETTLED_SQL,
  syncGroupMergeStatements } from '../../lib/core/sync/syncGroupMerge.js';
import { SYNC_GROUP_MERGE_READWISE_DROPPED_KEYS } from '../../lib/core/sync/syncGroupMergeReadwise.js';

/** The shared merge statements plus the desktop-only copy of the settings they remove. */
export function desktopSyncGroupMergeStatements(input: Parameters<typeof syncGroupMergeStatements>[0]) {
  const keys = SYNC_GROUP_MERGE_READWISE_DROPPED_KEYS;
  return [...syncGroupMergeStatements(input),
    { sql: `DELETE FROM settings WHERE key IN (${keys.map(() => '?').join(', ')})`, params: keys }];
}

/** True between a merging join and its first completed round, while the group's settings are still arriving. */
export function isAwaitingMergedGroupSettings(driver: DatabaseDriver, groupId: string) {
  return Boolean(driver.queryOne(SYNC_GROUP_MERGE_UNSETTLED_SQL, [groupId]));
}

/** The settings travel with the database round; attachments still on their way do not matter here. */
export function markMergedGroupSettingsArrived(driver: DatabaseDriver, groupId: string) {
  driver.execute(SYNC_GROUP_MERGE_SETTLE_SQL, [new Date().toISOString(), groupId]);
}
