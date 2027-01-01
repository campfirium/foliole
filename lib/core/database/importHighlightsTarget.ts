import type { BookSection } from '../import/bookTextIndex.js';

import type { DatabaseDriver } from './driver.js';
import { isKindleBookTopicId } from './importHighlightsIdentity.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { readParentChildOrder } from './parentChildOrder.js';
import { hashTextBody } from './textBodyHash.js';

/** Chapters and the parts of a long text are topics below the book that are not excerpts. */
const TEXT_TOPICS = `WITH RECURSIVE texts(id, parent_id) AS (
  SELECT id, parent_id FROM nodes WHERE id = ?
  UNION ALL
  SELECT child.id, child.parent_id FROM nodes child JOIN texts ON child.parent_id = texts.id
    WHERE child.kind = 'topic' AND child.anchor_link IS NULL AND child.deleted_at IS NULL)`;

/** Whether a topic is one the user would call the book: at the top, not an excerpt, a chapter, a PDF or only its highlights. */
export function canReceiveHighlights(driver: DatabaseDriver, nodeId: string) {
  if (isKindleBookTopicId(nodeId)) return false;
  const row = driver.queryOne<{ anchor_link: string | null; kind: string; parent_kind: string | null }>(
    `SELECT n.kind, n.anchor_link, parent.kind AS parent_kind FROM nodes n LEFT JOIN nodes parent ON parent.id = n.parent_id
      WHERE n.id = ? AND n.deleted_at IS NULL`, [nodeId]);
  if (row?.kind !== 'topic' || row.anchor_link || row.parent_kind === 'topic') return false;
  if (driver.queryOne("SELECT 1 FROM import_sources WHERE latest_node_id = ? AND lower(source_kind) = 'pdf' LIMIT 1", [nodeId])) return false;
  if (driver.queryOne(`${TEXT_TOPICS} SELECT 1 FROM texts WHERE id <> ? LIMIT 1`, [nodeId, nodeId])) return true;
  return Boolean(loadNodeBodyResolution(driver, nodeId)?.content.trim());
}

/** All texts of the book in reading order. */
function readBookSections(driver: DatabaseDriver, rootId: string): BookSection[] | null {
  const rows = driver.queryAll<{ id: string; parent_id: string | null }>(`${TEXT_TOPICS} SELECT id, parent_id FROM texts`, [rootId]);
  const texts = new Set(rows.map(({ id }) => id));
  const parents = new Set(rows.filter(({ id }) => id !== rootId).map(({ parent_id: parentId }) => parentId));
  const sections: BookSection[] = [];
  const waiting = [rootId];
  while (waiting.length > 0) {
    const nodeId = waiting.pop()!;
    const content = loadNodeBodyResolution(driver, nodeId)?.content;
    // A chapter that is not on this computer would make its highlights look missing.
    if (content === undefined) return null;
    sections.push({ content, nodeId });
    if (parents.has(nodeId)) waiting.push(...readParentChildOrder(driver, nodeId).childIds.filter((id) => texts.has(id)).reverse());
  }
  return sections;
}

export interface HighlightImportTarget {
  bodyHash: string;
  sections: BookSection[];
}

export function readHighlightImportTarget(driver: DatabaseDriver, nodeId: string): HighlightImportTarget | null {
  if (!canReceiveHighlights(driver, nodeId)) return null;
  const sections = readBookSections(driver, nodeId);
  if (!sections?.some(({ content }) => content.trim())) return null;
  return { bodyHash: hashTextBody(JSON.stringify(sections.map(({ content, nodeId: id }) => [id, hashTextBody(content)]))), sections };
}
