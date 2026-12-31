import { formatHighlightCardContent, replaceExcerptAnnotation } from '../annotations/textAnnotationContent.js';
import type { HighlightSourceBook } from '../import/highlightSourceBooks.js';

import { parseStoredAnchorLink } from './anchorLinkCodec.js';
import type { DatabaseDriver } from './driver.js';
import { insertImportedHighlightNodes } from './importDerivedHighlights.js';
import { type HighlightImportPlan, planHighlightImport, type PlannedHighlight } from './importHighlightsPlan.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { rewriteParentChildOrder } from './nodeOrderMutations.js';
import { readParentChildOrder } from './parentChildOrder.js';
import { applyParentContentChange } from './parentContentMutation.js';

export type HighlightImportResult =
  /** `tooLongCount` is how many highlights exceed what one text can hold and were left out. */
  | { addedNodeIds: string[]; notedNodeIds: string[]; status: 'imported'; tooLongCount: number }
  | { status: 'target_changed' };

function toHighlightRecord({ anchored, entry, nodeId }: PlannedHighlight) {
  const content = formatHighlightCardContent({ note: entry.note, text: entry.text });
  // Both computers of one user must arrive at the same marker for the same highlight.
  const anchorId = `imported-highlight-${nodeId}`;
  return anchored
    ? { ...anchored, anchorId, content }
    : { anchorId, content, kind: 'highlight' as const, label: null, nodeId, sourceText: entry.text };
}

function readStart(driver: DatabaseDriver, nodeId: string) {
  const row = driver.queryOne<{ anchor_link: string | null }>('SELECT anchor_link FROM nodes WHERE id = ?', [nodeId]);
  const locator = parseStoredAnchorLink(row?.anchor_link ?? null)?.locator;
  return locator && 'from' in locator && typeof locator.from === 'number' ? locator.from : null;
}

/** Puts each placed highlight before the next one in the text and leaves every other child where it was. */
function orderAddedHighlights(driver: DatabaseDriver, parentNodeId: string, added: PlannedHighlight[]) {
  const addedIds = new Set(added.map(({ nodeId }) => nodeId));
  const order = readParentChildOrder(driver, parentNodeId).childIds.filter((id) => !addedIds.has(id))
    .map((id) => ({ id, start: readStart(driver, id) }));
  for (const { anchored, nodeId } of added) {
    const start = anchored?.from ?? null;
    const next = start === null ? -1 : order.findIndex((item) => item.start !== null && item.start > start);
    order.splice(next < 0 ? order.length : next, 0, { id: nodeId, start });
  }
  rewriteParentChildOrder(driver, parentNodeId, order.map(({ id }) => id));
}

function addNotes(driver: DatabaseDriver, plan: HighlightImportPlan, importedAt: string) {
  for (const { nodeId, note } of plan.notes) {
    const content = loadNodeBodyResolution(driver, nodeId)?.content;
    if (content === undefined) continue;
    applyParentContentChange({ driver, nextContent: replaceExcerptAnnotation({ content, note }), nodeId,
      previousContent: content, updatedAt: importedAt });
  }
}

/** Adds what the plan found and changes nothing else; the plan is made again so it cannot be out of date. */
export function applyHighlightImport(driver: DatabaseDriver, input: {
  book: HighlightSourceBook;
  expectedBodyHash: string;
  importedAt: string;
  includeUnplaced: boolean;
  targetNodeId: string;
}): HighlightImportResult {
  return driver.transaction(() => {
    const plan = planHighlightImport(driver, input);
    if (!plan || plan.bodyHash !== input.expectedBodyHash) return { status: 'target_changed' };
    const placed = plan.highlights.filter(({ anchored }) => anchored)
      .sort((left, right) => left.anchored!.from! - right.anchored!.from!);
    const added = input.includeUnplaced ? [...placed, ...plan.highlights.filter(({ anchored }) => !anchored)] : placed;
    if (added.length > 0) {
      insertImportedHighlightNodes({ budgetFailures: [], driver, highlights: added.map(toHighlightRecord), importedAt: input.importedAt,
        parentContent: plan.content, parentNodeId: input.targetNodeId });
      orderAddedHighlights(driver, input.targetNodeId, added);
    }
    addNotes(driver, plan, input.importedAt);
    const childIds = new Set(readParentChildOrder(driver, input.targetNodeId).childIds);
    const addedNodeIds = added.map(({ nodeId }) => nodeId).filter((id) => childIds.has(id));
    return { addedNodeIds, notedNodeIds: plan.notes.map(({ nodeId }) => nodeId), status: 'imported',
      tooLongCount: added.length - addedNodeIds.length };
  });
}
