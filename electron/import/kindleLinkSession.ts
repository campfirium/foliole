import { listHighlightOriginals } from '../../lib/core/database/highlightOriginals.js';
import { planHighlightImport } from '../../lib/core/database/importHighlightsPlan.js';
import { canLinkKindleTopic } from '../../lib/core/database/kindleBookHighlights.js';
import type { NativeKindleLinkPreviewResult, NativeKindleLinkRunResult } from '../../lib/platform/nativeKindleImportContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';

import { writeBookHighlights } from './highlightImportWrite.js';

export function loadKindleLinkActionState(nodeId: string) {
  return runWithDatabaseConnectionOwner(() => ({ available: canLinkKindleTopic(openDatabaseConnection().driver, nodeId) }));
}

export function listKindleLinkOriginals(input: { nodeId: string; query: string }) {
  return runWithDatabaseConnectionOwner(() => listHighlightOriginals(openDatabaseConnection().driver, input)
    .map(({ id, suggested, title }) => ({ node_id: id, suggested, title })));
}

export function previewKindleLink(input: { nodeId: string; originalNodeId: string }) {
  return runWithDatabaseConnectionOwner((): NativeKindleLinkPreviewResult => {
    const { driver } = openDatabaseConnection();
    if (!canLinkKindleTopic(driver, input.nodeId)) return { status: 'topic_changed' };
    const plan = planHighlightImport(driver, { kindleTopicId: input.nodeId, targetNodeId: input.originalNodeId });
    if (!plan) return { status: 'original_unsupported' };
    const unmatched = plan.highlights.filter(({ passage }) => !passage).length;
    return { body_hash: plan.bodyHash, matched_count: plan.highlights.length + plan.leftBehind.length - unmatched,
      status: 'ready', title: driver.queryOne<{ title: string }>('SELECT title FROM nodes WHERE id = ?', [input.originalNodeId])?.title ?? '',
      unmatched_count: unmatched };
  });
}

export function runKindleLink(input: { expectedBodyHash: string; nodeId: string; originalNodeId: string }) {
  return runWithDatabaseConnectionOwner((): { changedNodeIds: string[]; result: NativeKindleLinkRunResult } => {
    if (!canLinkKindleTopic(openDatabaseConnection().driver, input.nodeId)) return { changedNodeIds: [], result: { status: 'target_changed' } };
    const written = writeBookHighlights({ expectedBodyHash: input.expectedBodyHash, includeUnplaced: true, kindleTopicId: input.nodeId,
      targetNodeId: input.originalNodeId });
    return written.status === 'imported' ? { changedNodeIds: written.changedNodeIds, result: { status: 'linked', topic_trashed: written.topicTrashed } }
      : { changedNodeIds: [], result: { status: 'target_changed' } };
  });
}
