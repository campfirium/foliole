import { applyHighlightImport } from '../../lib/core/database/importHighlightsApply.js';
import { planHighlightImport } from '../../lib/core/database/importHighlightsPlan.js';
import { upsertNodeSnapshot } from '../../lib/core/database/nodeMutations.js';
import { loadDerivedNodeOrder } from '../../lib/core/database/parentChildOrder.js';
import { groupHighlightSourceBooks } from '../../lib/core/import/highlightSourceBooks.js';
import { parseKindleClippings } from '../../lib/core/import/kindleClippings.js';

import { flushNodeSyncVersionWithDriver } from './nodeSyncVersionFromDriver.js';
import type { Peer } from './syncLibrary.testSupport.js';

export const BODY = [
  'The river froze early that year.', 'Nobody in the village had seen ice so thick.',
  'Children crossed it on the way to school.', 'An old man counted the days until spring.',
  'Nobody spoke of the bridge again.', 'By March the river was moving.'
].join('\n\n');

export const clipping = (kind: 'Highlight' | 'Note', place: string, body: string, book = 'The Long Winter (Jane Doe)') => (
  `${book}\n- Your ${kind} on Location ${place} | Added on Monday, March 4, 2024 10:11:12 AM\n\n${body}\n==========\n`
);

export function addTopic(peer: Peer, nodeId: string, content: string, extra: {
  anchorLink?: Parameters<typeof upsertNodeSnapshot>[1]['anchorLink']; parentNodeId?: string } = {}) {
  const at = '2026-10-01T00:00:00.000Z';
  upsertNodeSnapshot(peer.driver, { anchorLink: extra.anchorLink ?? null, content, createdAt: at, hostName: peer.name,
    isTitleManual: true, kind: 'topic', nodeId, parentNodeId: extra.parentNodeId ?? null, position: null, reveal: null,
    title: nodeId, updatedAt: at });
}

export function importFile(peer: Peer, text: string, options: { includeUnplaced?: boolean; importedAt?: string; topic?: string } = {}) {
  const book = groupHighlightSourceBooks(parseKindleClippings(text).records)[0]!;
  const targetNodeId = options.topic ?? 'topic';
  const plan = planHighlightImport(peer.driver, { book, targetNodeId })!;
  const result = applyHighlightImport(peer.driver, { book, expectedBodyHash: plan.bodyHash,
    importedAt: options.importedAt ?? '2026-10-02T00:00:00.000Z', includeUnplaced: options.includeUnplaced ?? true, targetNodeId });
  return { plan, result };
}

/** What the topic shows below it, in order. */
export function excerpts(peer: Peer, parentNodeId = 'topic') {
  const rows = new Map(peer.driver.queryAll<{ anchor_link: string; content: string; id: string }>(
    'SELECT id, content, anchor_link FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [parentNodeId]).map((row) => [row.id, row]));
  return loadDerivedNodeOrder(peer.driver).flatMap((id) => {
    const row = rows.get(id);
    if (!row) return [];
    const anchor = JSON.parse(row.anchor_link) as { locator?: { originalText: string }; sourceText?: string };
    return [{ content: row.content, id, place: anchor.locator?.originalText ?? null, sourceText: anchor.sourceText ?? null }];
  });
}

export function flushAll(peer: Peer, at: string) {
  for (const { id } of peer.driver.queryAll<{ id: string }>('SELECT id FROM nodes')) {
    flushNodeSyncVersionWithDriver(peer.driver, id, peer.name, at);
  }
}
