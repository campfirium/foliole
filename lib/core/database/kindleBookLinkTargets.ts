import { readWikiLinkTargetNodeId, splitWikiLinkInner, wikiLinkPointsAtTopic } from '../markdown/wikiLinkText.js';

import type { DatabaseDriver } from './driver.js';
import { nodeBacklinkSourcesQuery } from './nodeBacklinks.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { applyParentContentChange } from './parentContentMutation.js';
import { enqueueWorkspaceSearchInvalidationForNodeIds } from './searchIndexInvalidations.js';

const WIKI_LINK = /(?<!!)\[\[([^\]\n]+)\]\]/gu;

/** Points every link to one topic at another one, and keeps the words the reader sees. */
function retargetText(text: string, from: { id: string; title: string }, toNodeId: string) {
  const byAddress = text.replace(new RegExp(`foliole://node/${from.id}(?![A-Za-z0-9_-])`, 'gu'), `foliole://node/${toNodeId}`);
  return byAddress.replace(WIKI_LINK, (whole, inner: string) => {
    if (!wikiLinkPointsAtTopic(inner, from.id, from.title)) return whole;
    const { label, target } = splitWikiLinkInner(inner);
    const shown = label === target && readWikiLinkTargetNodeId(target) ? '' : `|${label}`;
    return `[[node-id:${toNodeId}${shown}]]`;
  });
}

/** A title says which topic is meant only while no other topic has it. */
function readLinkedTitle(driver: DatabaseDriver, nodeId: string) {
  const title = driver.queryOne<{ title: string }>('SELECT title FROM nodes WHERE id = ?', [nodeId])?.title.trim() ?? '';
  const shared = driver.queryOne('SELECT 1 FROM nodes WHERE id <> ? AND deleted_at IS NULL AND title = ? COLLATE NOCASE LIMIT 1', [nodeId, title]);
  return shared ? '' : title;
}

export function retargetTopicLinks(driver: DatabaseDriver, input: { fromNodeId: string; toNodeId: string; updatedAt: string }) {
  const title = readLinkedTitle(driver, input.fromNodeId);
  const from = { id: input.fromNodeId, title: title.toLocaleLowerCase() };
  const byTitle = nodeBacklinkSourcesQuery(from.id, title);
  // Links by title are looked for the way backlinks are; every other form holds the id.
  const ids = new Set([...(title ? driver.queryAll<{ id: string }>(byTitle.sql, byTitle.params) : []),
    ...driver.queryAll<{ id: string }>(`SELECT id FROM nodes WHERE deleted_at IS NULL
      AND (instr(content, ?) > 0 OR instr(reveal, ?) > 0 OR instr(reveal, '[[') > 0)`, [from.id, from.id])].map(({ id }) => id));
  const changed: string[] = [];
  for (const id of ids) {
    const reveal = driver.queryOne<{ reveal: string | null }>('SELECT reveal FROM nodes WHERE id = ?', [id])?.reveal ?? null;
    const content = loadNodeBodyResolution(driver, id)?.content;
    const nextContent = content === undefined ? undefined : retargetText(content, from, input.toNodeId);
    const nextReveal = reveal === null ? null : retargetText(reveal, from, input.toNodeId);
    if (content !== undefined && nextContent !== undefined && nextContent !== content) {
      const { affectedChildIds } = applyParentContentChange({ driver, nextContent, nodeId: id, previousContent: content, updatedAt: input.updatedAt });
      changed.push(id, ...affectedChildIds);
    }
    if (nextReveal !== reveal) {
      driver.execute('UPDATE nodes SET reveal = ?, updated_at = ?, sync_dirty = 1 WHERE id = ?', [nextReveal, input.updatedAt, id]);
      enqueueWorkspaceSearchInvalidationForNodeIds(driver, [id]);
      changed.push(id);
    }
  }
  return changed;
}
