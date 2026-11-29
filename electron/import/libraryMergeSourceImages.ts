import Database from 'better-sqlite3';

import { DatabaseUpgradeWorkerError, runDatabaseUpgradeWorker } from '../database/databaseUpgradeWorkerClient.js';
import { convertMergeSourceImages, MERGE_SOURCE_WRITER } from '../database/mergeSourceImageConversion.js';

/** Runs off the main thread so the app keeps working while a large source is converted. */
export async function convertLibraryMergeSourceImages(input: { assetsDir: string; dbPath: string }) {
  try {
    await runDatabaseUpgradeWorker({ ...input, hostName: MERGE_SOURCE_WRITER, scope: 'merge-source-images',
      snapshotPath: null }, () => undefined);
  } catch (error) {
    if (!(error instanceof DatabaseUpgradeWorkerError) || !error.retryOnMainThread) throw error;
    console.error('[library-merge] background image conversion unavailable; using the main thread', error);
    const sqlite = new Database(input.dbPath, { fileMustExist: true });
    try {
      sqlite.function('source_search_lower', { deterministic: true, directOnly: true },
        (value: unknown) => typeof value === 'string' ? value.toLowerCase() : null);
      convertMergeSourceImages(sqlite, input);
    } finally { sqlite.close(); }
  }
}
