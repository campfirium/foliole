import { enqueueExternalSearchBackfill, isExternalSearchIndexCurrent } from '../../lib/core/database/externalSearchIndex.js';
import { completeInvalidations, type SearchIndexInvalidationRow } from '../../lib/core/database/searchIndexInvalidations.js';
import { STORED_SOURCE_INVALIDATION_TYPES } from '../../lib/core/database/storedSourceSearchInvalidations.js';
import { resolveWorkspaceSearchStrategy } from '../../lib/core/database/workspaceSearchSidecarMetadata.js';

import { openDatabaseConnection } from './connection.js';
import { searchExternalDocuments as searchExternalIndex } from './externalSearchDocumentSearch.js';
import { indexQueuedExternalSources } from './externalSearchIndexStage.js';
import { searchReadwiseExternalDocuments as searchReadwiseIndex } from './readwiseManagedExternalDocuments.js';

/** Runs the external stage of search maintenance to completion on the test connection. */
export function indexExternalSearchForTests() {
  const connection = openDatabaseConnection();
  const { tokenizer } = resolveWorkspaceSearchStrategy(connection.sqlite);
  if (!isExternalSearchIndexCurrent(connection, tokenizer)) enqueueExternalSearchBackfill(connection.driver);
  const rows = connection.driver.queryAll<SearchIndexInvalidationRow & Record<string, unknown>>(
    `SELECT * FROM search_index_invalidations
     WHERE invalidation_type IN (SELECT value FROM json_each(?)) ORDER BY id`,
    [JSON.stringify(STORED_SOURCE_INVALIDATION_TYPES)]);
  const failures = indexQueuedExternalSources(connection, rows, tokenizer);
  if (failures.length > 0) throw new Error(failures.map((failure) => failure.message).join('; '));
  completeInvalidations(connection.driver, rows.map((row) => row.id));
}

export function searchExternalDocuments(...args: Parameters<typeof searchExternalIndex>) {
  indexExternalSearchForTests();
  return searchExternalIndex(...args);
}

export function searchReadwiseExternalDocuments(...args: Parameters<typeof searchReadwiseIndex>) {
  indexExternalSearchForTests();
  return searchReadwiseIndex(...args);
}
