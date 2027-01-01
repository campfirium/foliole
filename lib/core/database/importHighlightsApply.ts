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
  | { addedNodeIds: string[]; notedNodeIds: string[]; parentNodeIds: string[]; status: 'imported'; tooLongCount: number }
  | { status: 'target_changed' };

function toHighlightRecord({ entry, nodeId, passage }: PlannedHighlight, parentContent: string) {
  const record = {
    // Both computers of one user must arrive at the same marker for the same highlight.
    anchorId: `imported-highlight-${nodeId}`,
    content: formatHighlightCardContent({ note: entry.note, text: entry.text }),
    kind: 'highlight' as const, label: null, nodeId
  };
  return passage
    ? { ...record, from: passage.from, locatorText: parentContent.slice(passage.from, passage.to), to: passage.to }
    : { ...record, sourceText: entry.text };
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
  for (const { nodeId, passage } of added) {
    const start = passage?.from ?? null;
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

function addHighlights(driver: DatabaseDriver, input: {
  added: PlannedHighlight[]; content: string; importedAt: string; parentNodeId: string;
}) {
  insertImportedHighlightNodes({ budgetFailures: [], driver, highlights: input.added.map((item) => toHighlightRecord(item, input.content)),
    importedAt: input.importedAt, parentContent: input.content, parentNodeId: input.parentNodeId });
  const childIds = new Set(readParentChildOrder(driver, input.parentNodeId).childIds);
  const added = input.added.filter(({ nodeId }) => childIds.has(nodeId));
  orderAddedHighlights(driver, input.parentNodeId, added);
  return added.map(({ nodeId }) => nodeId);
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
    const parentNodeIds: string[] = [];
    const addedNodeIds: string[] = [];
    for (const { content, nodeId } of plan.sections) {
      const added = plan.highlights.filter(({ passage }) => passage?.nodeId === nodeId)
        .sort((left, right) => left.passage!.from - right.passage!.from);
      // What was not found anywhere goes after everything else in the book.
      if (nodeId === input.targetNodeId && input.includeUnplaced) added.push(...plan.highlights.filter(({ passage }) => !passage));
      if (added.length === 0) continue;
      parentNodeIds.push(nodeId);
      addedNodeIds.push(...addHighlights(driver, { added, content, importedAt: input.importedAt, parentNodeId: nodeId }));
    }
    addNotes(driver, plan, input.importedAt);
    const wantedCount = plan.highlights.filter(({ passage }) => passage || input.includeUnplaced).length;
    return { addedNodeIds, notedNodeIds: plan.notes.map(({ nodeId }) => nodeId), parentNodeIds, status: 'imported',
      tooLongCount: wantedCount - addedNodeIds.length };
  });
}
