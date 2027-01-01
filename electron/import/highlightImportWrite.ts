import { applyHighlightImport } from '../../lib/core/database/importHighlightsApply.js';
import type { HighlightSourceBook } from '../../lib/core/import/highlightSourceBooks.js';
import { openDatabaseConnection } from '../database/connection.js';
import { loadOrCreateDesktopHostName } from '../database/hostProfile.js';
import { flushNodeSyncVersionWithDriver } from '../database/nodeSyncVersions.js';
import { inspectFoliolePublishedDelete } from '../foliolePublish/foliolePublishManagement.js';
import { loadReviewSchedulerSettings } from '../reviewSchedulerSettings.js';

/** Runs one import with the SQLite writer reserved, so nothing can change between its plan and what it writes. */
export function writeWithSyncVersions<T extends { changedNodeIds: string[] }>(
  write: (driver: ReturnType<typeof openDatabaseConnection>['driver'], importedAt: string) => T
) {
  const { driver, sqlite } = openDatabaseConnection();
  const importedAt = new Date().toISOString();
  const hostName = loadOrCreateDesktopHostName(importedAt);
  return sqlite.transaction(() => {
    const result = write(driver, importedAt);
    for (const nodeId of new Set(result.changedNodeIds)) flushNodeSyncVersionWithDriver(driver, nodeId, hostName, importedAt);
    return result;
  }).immediate();
}

export function writeBookHighlights(input: {
  book?: HighlightSourceBook | null;
  expectedBodyHash: string;
  includeUnplaced: boolean;
  kindleTopicId: string | null;
  targetNodeId: string;
}) {
  const { defaultPriority } = loadReviewSchedulerSettings().pushQueue;
  // A page on the user's site is only ever taken down by the user, so its topic cannot go to Trash here.
  const keepKindleTopic = input.kindleTopicId !== null && inspectFoliolePublishedDelete([input.kindleTopicId]).status !== 'allowed';
  return writeWithSyncVersions((driver, importedAt) => {
    const result = applyHighlightImport(driver, { ...input, defaultPriority, importedAt, keepKindleTopic });
    if (result.status !== 'imported') return { ...result, changedNodeIds: [] };
    const gained = [...result.addedNodeIds, ...result.movedNodeIds];
    const changed = [...gained, ...result.notedNodeIds, ...result.alsoChangedNodeIds];
    const unplaced = driver.queryOne<{ count: number }>(
      `SELECT count(*) AS count FROM nodes WHERE id IN (SELECT value FROM json_each(?))
         AND json_extract(anchor_link, '$.locator') IS NULL`, [JSON.stringify(gained)]);
    return { ...result, unplacedCount: unplaced?.count ?? 0, changedNodeIds: changed.length === 0 ? []
      : [...new Set([input.targetNodeId, ...(input.kindleTopicId ? [input.kindleTopicId] : []), ...result.parentNodeIds, ...changed])] };
  });
}
