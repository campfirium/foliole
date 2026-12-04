import { rmSync } from 'node:fs';
import path from 'node:path';

import { appendMainProcessDiagnosticLog } from '../diagnostics/mainProcessDiagnostics.js';

import { resolveExternalSearchDatabasePath } from './databaseFilePaths.js';

const EARLIER_CACHE_FILE = 'external-search-cache.db';

/** Earlier builds kept external search data in its own database. A file that cannot go now is retried next start. */
export function removeRetiredExternalSearchCache(databasePath: string) {
  const files = [resolveExternalSearchDatabasePath(databasePath), path.join(path.dirname(databasePath), EARLIER_CACHE_FILE)];
  for (const file of files) {
    // The database goes last, so leftover journals are never paired with a later file of the same name.
    for (const suffix of ['-wal', '-shm', '']) {
      try {
        rmSync(`${file}${suffix}`, { force: true });
      } catch (error) {
        appendMainProcessDiagnosticLog('retired_external_search_cache_removal_failed', { error });
        break;
      }
    }
  }
}
