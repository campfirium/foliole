import { createRequire } from 'node:module';
import { parentPort, workerData } from 'node:worker_threads';

import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import {
  isWorkspaceInvalidationRow,
  processClaimedInvalidationRows,
  type SearchIndexInvalidationRow
} from '../../lib/core/database/searchIndexInvalidations.js';
import { rebuildWorkspaceSearchIndexes } from '../../lib/core/database/workspaceSearchIndex.js';
import {
  readWorkspaceSearchSidecarRebuildStatus,
  rebuildWorkspaceSearchSidecar,
  type WorkspaceSearchSidecarRebuildStatus
} from '../../lib/core/database/workspaceSearchSidecar.js';
import { createBetterSqlite3Driver } from '../database/betterSqlite3Driver.js';
import { indexQueuedExternalSources } from '../database/externalSearchIndexStage.js';

import type { SearchIndexWorkerInput } from './searchIndexWorkerContract.js';
import type { WorkerResultSuccess } from './searchIndexWorkerTransport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

type WorkerOutput =
  | WorkerResultSuccess
  | { message: string; ok: false; stack?: string };

function toWorkerError(error: unknown): WorkerOutput {
  if (error instanceof Error) {
    return {
      message: error.message,
      ok: false,
      ...(error.stack ? { stack: error.stack } : {})
    };
  }
  return { message: 'Unknown search index rebuild worker failure', ok: false };
}

/** A workspace failure is reported rather than thrown, so queued external sources still get indexed. */
function indexQueuedWorkspaceRows(
  driver: DatabaseDriver, status: WorkspaceSearchSidecarRebuildStatus, rows: SearchIndexInvalidationRow[]
) {
  try {
    if (status.status !== 'ready') throw new Error(status.error ?? 'Search index is not ready.');
    processClaimedInvalidationRows(driver, rows);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function runWorker(input: SearchIndexWorkerInput): WorkerOutput {
  // Main bookkeeping runs in the shared write queue; this stage writes only search and temp tables.
  const sqlite = new BetterSqlite3(input.dbPath);
  try {
    sqlite.pragma('foreign_keys = ON');
    sqlite.prepare('ATTACH DATABASE ? AS search').run(input.searchDbPath);
    const connection = { driver: createBetterSqlite3Driver(sqlite), sqlite };
    if ('strategy' in input) {
      let coveredId = 0;
      const status = rebuildWorkspaceSearchSidecar(connection, {
        strategy: input.strategy, source: input.source, retirePending: false,
        onCoveredId: (id) => { coveredId = id; },
        rebuildWorkspaceSearchIndexes: (driver) => rebuildWorkspaceSearchIndexes(driver)
      });
      return { ok: true, status, coveredId };
    }
    const status = readWorkspaceSearchSidecarRebuildStatus(sqlite);
    if (!status) throw new Error('Search index is not ready.');
    const workspaceError = indexQueuedWorkspaceRows(connection.driver, status, input.rows);
    const itemFailures = indexQueuedExternalSources(
      connection, input.rows.filter((row) => !isWorkspaceInvalidationRow(row)), input.externalTokenizer);
    return { ok: true, status, itemFailures, ...(workspaceError === undefined ? {} : { workspaceError }) };
  } catch (error) {
    return toWorkerError(error);
  } finally {
    sqlite.close();
  }
}

parentPort?.postMessage(runWorker(workerData as SearchIndexWorkerInput));
