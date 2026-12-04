import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import {
  externalSearchEntryKind,
  isExternalSearchIndexCurrent,
  readStoredExternalSearchEntry,
  resetExternalSearchIndex,
  toExternalFileStem,
  writeExternalSearchEntry,
  type ExternalSearchEntry
} from '../../lib/core/database/externalSearchIndex.js';
import type { FullTextSearchTokenizer } from '../../lib/core/database/fullTextSearchIndexStrategy.js';
import type { DatabaseConnectionLike } from '../../lib/core/database/migrationTypes.js';
import type { SearchIndexInvalidationRow } from '../../lib/core/database/searchIndexInvalidations.js';
import type { StoredSourceInvalidationType } from '../../lib/core/database/storedSourceSearchInvalidations.js';

/** Bounds how long one search-database transaction can make another search writer wait. */
const ITEMS_PER_TRANSACTION = 100;

export interface SearchIndexItemFailure {
  id: number;
  message: string;
}

interface StageConnection extends DatabaseConnectionLike {
  driver: DatabaseDriver;
}

interface OpenedFileRow extends Record<string, unknown> {
  file_size: number | null;
  last_opened_at: string;
  modified_at: string | null;
}

function isMissingFile(error: unknown) {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

function readOpenedEntry(driver: DatabaseDriver, absolutePath: string): ExternalSearchEntry | null {
  const row = driver.queryOne<OpenedFileRow>(`SELECT file_size, modified_at, last_opened_at
    FROM local_files WHERE absolute_path = ? AND missing_at IS NULL`, [absolutePath]);
  if (!row) return null;
  let content: string;
  try {
    content = readFileSync(absolutePath, 'utf8');
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw error;
  }
  const fileName = path.basename(absolutePath);
  const extension = path.extname(fileName).toLowerCase() === '.txt' ? 'txt' : 'md';
  return {
    content,
    heading: '',
    metadata: JSON.stringify({ absolutePath, fileName, extension, sizeBytes: row.file_size,
      modifiedAt: row.modified_at, lastOpenedAt: row.last_opened_at }),
    path: `${fileName} ${absolutePath}`,
    title: toExternalFileStem(fileName)
  };
}

function indexQueuedSource(driver: DatabaseDriver, row: SearchIndexInvalidationRow) {
  const kind = externalSearchEntryKind(row.invalidation_type as StoredSourceInvalidationType);
  const entry = kind === 'opened'
    ? readOpenedEntry(driver, row.target_id)
    : readStoredExternalSearchEntry(driver, kind, row.target_id);
  writeExternalSearchEntry(driver, kind, row.target_id, entry);
}

/** Worker stage: one failing article is reported on its own and never rolls its neighbours back. */
export function indexQueuedExternalSources(
  connection: StageConnection, rows: SearchIndexInvalidationRow[], tokenizer: FullTextSearchTokenizer
) {
  if (!isExternalSearchIndexCurrent(connection, tokenizer)) resetExternalSearchIndex(connection, tokenizer);
  const failures: SearchIndexItemFailure[] = [];
  for (let start = 0; start < rows.length; start += ITEMS_PER_TRANSACTION) {
    connection.driver.transaction(() => {
      for (const row of rows.slice(start, start + ITEMS_PER_TRANSACTION)) {
        try {
          indexQueuedSource(connection.driver, row);
        } catch (error) {
          failures.push({ id: row.id, message: error instanceof Error ? error.message : String(error) });
        }
      }
    });
  }
  return failures;
}
