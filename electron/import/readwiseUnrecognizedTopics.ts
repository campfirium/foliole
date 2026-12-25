import type { DatabaseRow } from '../../lib/core/database/driver.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';

import { loadReadwiseSourceArtifacts } from './readwiseSourceCutoverArtifacts.js';
import { groupReadwiseSourceArtifacts, hasReadwiseLegacyIdentity } from './readwiseSourceCutoverMatching.js';

interface NodeRow extends DatabaseRow { node_id: string }

/**
 * Counts Topics of the retired folder import that enabling API mode here could import a second time.
 * It asks what this computer can recognize, not which computer imported them: every computer starts with
 * the same source ids, so a synced record can carry this computer's id and still describe another article.
 */
export async function countUnrecognizedReadwiseTopics() {
  const { localIds, unboundIds } = await runWithDatabaseConnectionOwner(() => ({
    localIds: loadLocallyImportedTopicIds(), unboundIds: loadUnboundTopicIds()
  }));
  if (unboundIds.length === 0) return 0;
  const recognized = localIds.size === 0 ? new Set<string>()
    : new Set(groupReadwiseSourceArtifacts(await loadReadwiseSourceArtifacts())
      .filter((artifact) => localIds.has(artifact.latestNodeId) && hasReadwiseLegacyIdentity(artifact))
      .map((artifact) => artifact.latestNodeId));
  return unboundIds.filter((id) => !recognized.has(id)).length;
}

function loadUnboundTopicIds() {
  return openDatabaseConnection().driver.queryAll<NodeRow>(
    `SELECT DISTINCT source.latest_node_id AS node_id FROM import_sources source
     JOIN nodes node ON node.id = source.latest_node_id AND node.deleted_at IS NULL
     WHERE source.source_ref LIKE 'readwise:%' AND source.remote_document_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM import_sources bound
         WHERE bound.latest_node_id = source.latest_node_id AND bound.remote_document_id IS NOT NULL)`
  ).map((row) => row.node_id);
}

function loadLocallyImportedTopicIds() {
  return new Set(openDatabaseConnection().driver.queryAll<NodeRow>(
    'SELECT DISTINCT last_node_id AS node_id FROM keep_import_items WHERE last_node_id IS NOT NULL'
  ).map((row) => row.node_id));
}
