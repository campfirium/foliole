import { formatHighlightCardContent, replaceExcerptAnnotation } from '../annotations/textAnnotationContent.js';
import type { HighlightSourceBook, HighlightSourceEntry } from '../import/highlightSourceBooks.js';
import type { PushQueuePriority } from '../review/unifiedPushQueueRules.js';

import { parseStoredAnchorLink } from './anchorLinkCodec.js';
import type { DatabaseDriver } from './driver.js';
import { insertImportedHighlightNodes, toImportedAnchorLink } from './importDerivedHighlights.js';
import { deriveImportedHighlightImageRegions } from './importedHighlightImageRegions.js';
import { type HighlightImportPlan, planHighlightImport, type PlannedHighlight, type PlannedNote } from './importHighlightsPlan.js';
import { compareSourcePlaces, toSourcePlace } from './kindleBookHighlights.js';
import { moveHighlightsToBook, retireKindleTopic } from './kindleBookLink.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { rewriteParentChildOrder } from './nodeOrderMutations.js';
import { readParentChildOrder } from './parentChildOrder.js';
import { applyParentContentChange } from './parentContentMutation.js';

export type HighlightImportResult =
  /** `tooLongCount` is how many highlights exceed what one text can hold and were left out. */
  | {
    addedNodeIds: string[];
    /** Whatever else changed around a Kindle topic: itself, links to it, reading schedules. */
    alsoChangedNodeIds: string[];
    movedNodeIds: string[];
    notedNodeIds: string[];
    parentNodeIds: string[];
    status: 'imported';
    tooLongCount: number;
    topicTrashed: boolean;
  }
  | { status: 'target_changed' };

/** What a later search for the place needs. A note that belongs to no highlight is not a text from the book. */
export function toUnplacedSource(entry: HighlightSourceEntry) {
  const sourcePlace = toSourcePlace(entry);
  return { ...(sourcePlace ? { sourcePlace } : {}), ...(entry.kind === 'highlight' ? { sourceText: entry.text } : {}) };
}

function toHighlightRecord({ entry, nodeId, passage }: PlannedHighlight, parentContent: string) {
  const record = {
    // Both computers of one user must arrive at the same marker for the same highlight.
    anchorId: `imported-highlight-${nodeId}`,
    content: formatHighlightCardContent({ note: entry.note, text: entry.text }),
    kind: 'highlight' as const, label: null, nodeId
  };
  return passage
    ? { ...record, from: passage.from, locatorText: parentContent.slice(passage.from, passage.to), to: passage.to }
    : { ...record, ...toUnplacedSource(entry) };
}

/** Gives a highlight that came over from the Kindle topic its place; everything the user made of it stays. */
function placeMovedHighlight(driver: DatabaseDriver, item: PlannedHighlight, input: { content: string; importedAt: string }) {
  const record = toHighlightRecord(item, input.content);
  const regions = deriveImportedHighlightImageRegions({ anchorId: record.anchorId, content: input.content, locators: [item.passage!] });
  driver.execute('UPDATE nodes SET anchor_link = ?, image_regions = ?, updated_at = ?, sync_dirty = 1 WHERE id = ?',
    [toImportedAnchorLink(record), regions ? JSON.stringify(regions) : null, input.importedAt, item.nodeId]);
}

function readStart(driver: DatabaseDriver, nodeId: string) {
  const row = driver.queryOne<{ anchor_link: string | null }>('SELECT anchor_link FROM nodes WHERE id = ?', [nodeId]);
  const locator = parseStoredAnchorLink(row?.anchor_link ?? null)?.locator;
  return locator && 'from' in locator && typeof locator.from === 'number' ? locator.from : null;
}

/** Puts each added child that has a start before the next one and leaves every other child where it was. */
export function orderAddedHighlights(driver: DatabaseDriver, parentNodeId: string,
  added: Array<{ nodeId: string; start: number | null }>, startOf = (nodeId: string) => readStart(driver, nodeId)) {
  const addedIds = new Set(added.map(({ nodeId }) => nodeId));
  const order = readParentChildOrder(driver, parentNodeId).childIds.filter((id) => !addedIds.has(id))
    .map((id) => ({ id, start: startOf(id) }));
  for (const { nodeId, start } of added) {
    const next = start === null ? -1 : order.findIndex((item) => item.start !== null && item.start > start);
    order.splice(next < 0 ? order.length : next, 0, { id: nodeId, start });
  }
  rewriteParentChildOrder(driver, parentNodeId, order.map(({ id }) => id));
}

export function addHighlightNotes(driver: DatabaseDriver, notes: PlannedNote[], importedAt: string) {
  for (const { nodeId, note } of notes) {
    const content = loadNodeBodyResolution(driver, nodeId)?.content;
    if (content === undefined) continue;
    applyParentContentChange({ driver, nextContent: replaceExcerptAnnotation({ content, note }), nodeId,
      previousContent: content, updatedAt: importedAt });
  }
}

function addHighlights(driver: DatabaseDriver, input: {
  added: PlannedHighlight[]; content: string; importedAt: string; parentNodeId: string;
}) {
  insertImportedHighlightNodes({ budgetFailures: [], driver, importedAt: input.importedAt, parentContent: input.content,
    highlights: input.added.filter(({ moving }) => !moving).map((item) => toHighlightRecord(item, input.content)),
    parentNodeId: input.parentNodeId });
  for (const item of input.added) {
    if (item.moving && item.passage) placeMovedHighlight(driver, item, input);
  }
  const childIds = new Set(readParentChildOrder(driver, input.parentNodeId).childIds);
  const added = input.added.filter(({ nodeId }) => childIds.has(nodeId));
  orderAddedHighlights(driver, input.parentNodeId, added.map(({ nodeId, passage }) => ({ nodeId, start: passage?.from ?? null })));
  return added;
}

interface ApplyInput {
  book?: HighlightSourceBook | null;
  defaultPriority?: PushQueuePriority;
  expectedBodyHash: string;
  importedAt: string;
  includeUnplaced: boolean;
  keepKindleTopic?: boolean;
  /** The Kindle topic whose highlights come over into the book. */
  kindleTopicId?: string | null;
  targetNodeId: string;
}

/** The highlights to write into each text of the book, in order; what has no place goes to the end of the book. */
function groupBySection(plan: HighlightImportPlan, input: ApplyInput) {
  const unplaced = input.includeUnplaced ? plan.highlights.filter(({ passage }) => !passage)
    .sort((left, right) => compareSourcePlaces(left.entry, right.entry)) : [];
  return plan.sections.flatMap(({ content, nodeId }) => {
    const added = plan.highlights.filter(({ passage }) => passage?.nodeId === nodeId)
      .sort((left, right) => left.passage!.from - right.passage!.from);
    if (nodeId === input.targetNodeId) added.push(...unplaced);
    return added.length > 0 ? [{ added, content, importedAt: input.importedAt, parentNodeId: nodeId }] : [];
  });
}

/** Adds what the plan found and changes nothing else; the plan is made again so it cannot be out of date. */
export function applyHighlightImport(driver: DatabaseDriver, input: ApplyInput): HighlightImportResult {
  return driver.transaction(() => {
    const plan = planHighlightImport(driver, input);
    if (!plan || plan.bodyHash !== input.expectedBodyHash) return { status: 'target_changed' };
    const groups = groupBySection(plan, input);
    const moves = groups.flatMap(({ added, parentNodeId }) => added.flatMap(({ moving, nodeId }) => (moving ? [{ nodeId, parentNodeId }] : [])));
    const readingNodeIds = plan.kindleTopicId ? moveHighlightsToBook(driver, { ...input, kindleTopicId: plan.kindleTopicId, moves }) : [];
    const written = groups.flatMap((group) => addHighlights(driver, group));
    addHighlightNotes(driver, plan.notes, input.importedAt);
    const retired = plan.kindleTopicId && !input.keepKindleTopic ? retireKindleTopic(driver, { importedAt: input.importedAt, kindleTopicId: plan.kindleTopicId,
      leftBehind: plan.leftBehind, targetNodeId: input.targetNodeId }) : { changedNodeIds: [], topicTrashed: false };
    const wantedCount = groups.reduce((count, { added }) => count + added.length, 0);
    return {
      addedNodeIds: written.filter(({ moving }) => !moving).map(({ nodeId }) => nodeId),
      alsoChangedNodeIds: [...new Set([...readingNodeIds, ...retired.changedNodeIds])],
      movedNodeIds: moves.map(({ nodeId }) => nodeId), notedNodeIds: plan.notes.map(({ nodeId }) => nodeId),
      parentNodeIds: groups.map(({ parentNodeId }) => parentNodeId), status: 'imported',
      tooLongCount: wantedCount - written.length, topicTrashed: retired.topicTrashed
    };
  });
}
