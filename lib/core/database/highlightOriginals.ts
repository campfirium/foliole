import { titleSimilarity } from '../import/titleSimilarity.js';

import type { DatabaseDriver } from './driver.js';
import { isKindleBookTopicId } from './importHighlightsIdentity.js';

const MAX_LISTED = 100;

/** The topics that could be the book of a Kindle topic, the likeliest title first and then the latest. */
export function listHighlightOriginals(driver: DatabaseDriver, input: { nodeId: string; query: string }) {
  const wanted = driver.queryOne<{ title: string }>('SELECT title FROM nodes WHERE id = ?', [input.nodeId])?.title ?? '';
  const query = input.query.trim().toLocaleLowerCase();
  const listed = driver.queryAll<{ id: string; title: string }>(`SELECT n.id, n.title FROM nodes n LEFT JOIN nodes parent ON parent.id = n.parent_id
    WHERE n.kind = 'topic' AND n.deleted_at IS NULL AND n.anchor_link IS NULL AND (parent.id IS NULL OR parent.kind <> 'topic')
      AND (n.body_blob_hash IS NOT NULL OR length(trim(n.content)) > 0
        OR EXISTS (SELECT 1 FROM nodes child WHERE child.parent_id = n.id AND child.kind = 'topic' AND child.anchor_link IS NULL AND child.deleted_at IS NULL))
      AND NOT EXISTS (SELECT 1 FROM import_sources s WHERE s.latest_node_id = n.id AND lower(s.source_kind) = 'pdf')
    ORDER BY n.updated_at DESC, n.id`)
    .filter(({ id, title }) => !isKindleBookTopicId(id) && title.toLocaleLowerCase().includes(query))
    .map((row) => ({ ...row, similarity: titleSimilarity(row.title, wanted.replace(/\s*[(（]Kindle[)）]$/u, '')) }))
    .sort((left, right) => right.similarity - left.similarity).slice(0, MAX_LISTED);
  const onlySameTitle = listed[1]?.similarity !== 1;
  return listed.map(({ id, similarity, title }) => ({ id, suggested: similarity === 1 && onlySameTitle, title }));
}
