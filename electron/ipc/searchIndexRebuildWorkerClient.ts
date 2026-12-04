import { enqueueExternalSearchBackfill, isExternalSearchIndexCurrent } from '../../lib/core/database/externalSearchIndex.js';
import type { FullTextSearchIndexStrategy } from '../../lib/core/database/fullTextSearchIndexStrategy.js';
import {
  claimSearchIndexInvalidations,
  completeInvalidations,
  failInvalidations,
  hasFreshSearchIndexInvalidations,
  isWorkspaceInvalidationRow,
  readSearchIndexInvalidationBacklog,
  type SearchIndexInvalidationRow
} from '../../lib/core/database/searchIndexInvalidations.js';
import { retireSearchPendingThrough } from '../../lib/core/database/searchPendingState.js';
import { prepareWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';
import { resolveWorkspaceSearchStrategy } from '../../lib/core/database/workspaceSearchSidecarMetadata.js';
import { markWorkspaceSearchSourceRevisionQueued } from '../../lib/core/database/workspaceSearchSourceState.js';
import { openDatabaseConnection } from '../database/connection.js';
import { runDesktopDatabaseWrite } from '../database/desktopDatabaseWriteQueue.js';

import { runSearchWorker, type WorkerResultSuccess } from './searchIndexWorkerTransport.js';

export async function runWorkspaceSearchRebuildInWorker(strategy: FullTextSearchIndexStrategy, signal?: AbortSignal) {
  const source = await runDesktopDatabaseWrite('background', () => (
    markWorkspaceSearchSourceRevisionQueued(openDatabaseConnection().driver)
  ));
  const result = await runSearchWorker({ strategy, source }, signal);
  if (result.status.status === 'ready') {
    await runDesktopDatabaseWrite('background', () => {
      retireSearchPendingThrough(openDatabaseConnection().driver, result.coveredId ?? 0);
    });
  }
  return result.status;
}

/** Queues every stored source when the external index was built for another version or tokenizer. */
function prepareExternalSearchBackfill() {
  const connection = openDatabaseConnection();
  const { tokenizer } = resolveWorkspaceSearchStrategy(connection.sqlite);
  const reset = !isExternalSearchIndexCurrent(connection, tokenizer);
  if (reset) enqueueExternalSearchBackfill(connection.driver);
  return { reset, tokenizer };
}

function recordMaintenanceResult(rows: SearchIndexInvalidationRow[], result: WorkerResultSuccess) {
  const driver = openDatabaseConnection().driver;
  const itemFailures = new Map((result.itemFailures ?? []).map((item) => [item.id, item.message]));
  const completed: number[] = [];
  let failed = 0;
  for (const row of rows) {
    const itemFailure = itemFailures.get(row.id);
    if (itemFailure !== undefined) failInvalidations(driver, [row.id], new Error(itemFailure));
    else if (result.workspaceError !== undefined && isWorkspaceInvalidationRow(row)) failed += 1;
    else completed.push(row.id);
  }
  if (failed > 0) {
    failInvalidations(driver, rows.filter(isWorkspaceInvalidationRow).map((row) => row.id), new Error(result.workspaceError));
  }
  completeInvalidations(driver, completed);
  return { failed, processed: completed.length };
}

function readRemainingWork() {
  const driver = openDatabaseConnection().driver;
  const more = hasFreshSearchIndexInvalidations(driver);
  return { more, retryLater: !more && readSearchIndexInvalidationBacklog(driver).total_count > 0 };
}

export async function runWorkspaceSearchMaintenanceInWorker(limit: number, signal?: AbortSignal) {
  const strategy = await runDesktopDatabaseWrite('background', () => (
    prepareWorkspaceSearchSidecar(openDatabaseConnection())
  ));
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (strategy) {
    const status = await runWorkspaceSearchRebuildInWorker(strategy, signal);
    if (status.status !== 'ready') throw new Error(status.error ?? 'Search index is not ready.');
  }
  const external = await runDesktopDatabaseWrite('background', prepareExternalSearchBackfill);
  const rows = await runDesktopDatabaseWrite('background', () => (
    claimSearchIndexInvalidations(openDatabaseConnection().driver, limit)
  ));
  if (rows.length === 0 && !external.reset) return { failed: 0, processed: 0, more: false, retryLater: false };
  try {
    const result = await runSearchWorker({ rows, externalTokenizer: external.tokenizer }, signal);
    return await runDesktopDatabaseWrite('background', () => (
      { ...recordMaintenanceResult(rows, result), ...readRemainingWork() }
    ));
  } catch (error) {
    await runDesktopDatabaseWrite('background', () => {
      failInvalidations(openDatabaseConnection().driver, rows.map((row) => row.id), error);
    });
    if (signal?.aborted) throw error;
    // Any whole-round failure keeps the scheduler's backoff, whichever index the rows belong to.
    return { failed: rows.length, processed: 0, more: false, retryLater: true };
  }
}
