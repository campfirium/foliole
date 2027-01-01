import { parseExcerptAnnotationContent } from '../annotations/textAnnotationContent.js';
import { placeInBook, type PlacementReference, type PlaceScale } from '../import/bookPlacement.js';
import { type BookPassage, type BookTextIndex, indexBookText, positionOf } from '../import/bookTextIndex.js';
import type { HighlightSourceBook, HighlightSourceEntry } from '../import/highlightSourceBooks.js';

import { parseStoredAnchorLink } from './anchorLinkCodec.js';
import type { DatabaseDriver } from './driver.js';
import { createKindleCopyFilter, readEntryState } from './importHighlightsEntryState.js';
import { HIGHLIGHT_FILE_ID_PREFIX, kindleBookTopicId } from './importHighlightsIdentity.js';
import { type HighlightImportTarget, readHighlightImportTarget } from './importHighlightsTarget.js';
import { readKindleTopicHighlights, toSourcePlace } from './kindleBookHighlights.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { hashTextBody } from './textBodyHash.js';

export interface PlannedHighlight {
  entry: HighlightSourceEntry;
  /** Set for a highlight that already exists in the book's Kindle topic and comes over from there. */
  moving?: { untouched: boolean };
  nodeId: string;
  /** Where it goes in the text; null when that was not found. */
  passage: BookPassage | null;
}

export interface PlannedNote {
  nodeId: string;
  note: string;
}

export interface HighlightImportPlan {
  alreadyImportedCount: number;
  bodyHash: string;
  highlights: PlannedHighlight[];
  /** Notes in the file that differ from one the user already has, which stays. */
  keptNoteCount: number;
  /** The topic the highlights come over from, if there is one. */
  kindleTopicId: string | null;
  /** Untouched highlights of that topic that would only repeat one the book has; they stay behind. */
  leftBehind: string[];
  notes: PlannedNote[];
  /** Highlights of the file left out because another one of them already covers that place in the text. */
  samePlaceCount: number;
  sections: HighlightImportTarget['sections'];
  trashedCount: number;
}

interface ChildHighlight {
  from: number;
  id: string;
  /** The book's text it is in: one place is a range in one of them. */
  nodeId: string;
  planned?: PlannedHighlight;
  to: number;
}

function readPlacedHighlights(driver: DatabaseDriver, parentNodeId: string): ChildHighlight[] {
  return driver.queryAll<{ anchor_link: string; id: string }>(
    'SELECT id, anchor_link FROM nodes WHERE parent_id = ? AND deleted_at IS NULL AND anchor_link IS NOT NULL', [parentNodeId]
  ).flatMap((row) => {
    const anchor = parseStoredAnchorLink(row.anchor_link);
    const locator = anchor?.locator;
    return anchor?.kind === 'highlight' && locator && 'originalText' in locator
      && typeof locator.from === 'number' && typeof locator.to === 'number'
      ? [{ from: locator.from, id: row.id, nodeId: parentNodeId, to: locator.to }] : [];
  });
}

/** The user's own note always stays; one from the file is only added where there is none. */
function planNote(driver: DatabaseDriver, plan: HighlightImportPlan, nodeId: string, note: string | null) {
  if (!note || plan.notes.some((planned) => planned.nodeId === nodeId)) return;
  const content = loadNodeBodyResolution(driver, nodeId)?.content;
  if (content === undefined) return;
  const current = parseExcerptAnnotationContent({ content }).note;
  if (!current) plan.notes.push({ nodeId, note });
  else if (current !== note) plan.keptNoteCount += 1;
}

const placeNumber = (entry: HighlightSourceEntry, scale: PlaceScale) => {
  const place = toSourcePlace(entry);
  return place?.unit === scale ? place.at : null;
};

/** What was imported earlier and still has its place tells where the places around it are. */
function readReferences(index: BookTextIndex, existing: Map<string, HighlightSourceEntry>, taken: ChildHighlight[],
  scale: PlaceScale): PlacementReference[] {
  return taken.flatMap(({ from, id, nodeId }) => {
    const entry = existing.get(id);
    const place = entry ? placeNumber(entry, scale) : null;
    const position = place === null ? null : positionOf(index, nodeId, from);
    return place === null || position === null ? [] : [{ place, position }];
  });
}

const within = (inner: BookPassage | ChildHighlight, outer: BookPassage | ChildHighlight) => (
  outer.nodeId === inner.nodeId && outer.from <= inner.from && outer.to >= inner.to
);

const overlapping = (left: BookPassage | ChildHighlight, right: BookPassage | ChildHighlight) => (
  left.nodeId === right.nodeId && left.from < right.to && left.to > right.from
);

function findPassagesOfBook(plan: HighlightImportPlan, existing: Map<string, HighlightSourceEntry>,
  taken: ChildHighlight[], candidates: PlannedHighlight[]) {
  const wanted = candidates.filter(({ entry }) => entry.kind === 'highlight');
  if (wanted.length === 0) return [];
  const scale = [...existing.values(), ...wanted.map(({ entry }) => entry)].some(({ location }) => location) ? 'location' : 'page';
  const index = indexBookText(plan.sections);
  const passages = placeInBook(index, wanted.map(({ entry }) => ({ place: placeNumber(entry, scale), text: entry.text })),
    { known: readReferences(index, existing, taken, scale), scale });
  return wanted.flatMap((candidate, at) => (passages[at] ? [{ candidate, passage: passages[at] }] : []));
}

/** Counts a highlight that the book has already; true when the file's own copy of it is not needed. */
function dropRepeated(driver: DatabaseDriver, plan: HighlightImportPlan, candidate: PlannedHighlight, same: ChildHighlight) {
  if (candidate.moving) {
    // A copy the user worked on comes over as well, next to the one that is there.
    if (!candidate.moving.untouched) return false;
    plan.leftBehind.push(candidate.nodeId);
  } else if (same.planned && !same.planned.moving) {
    plan.samePlaceCount += 1;
    same.planned.entry = { ...same.planned.entry, note: same.planned.entry.note ?? candidate.entry.note };
  } else {
    plan.alreadyImportedCount += 1;
    planNote(driver, plan, same.id, candidate.entry.note);
  }
  return true;
}

/** One place in the text holds one highlight, whether it was there before or comes from the same file. */
function placeHighlights(driver: DatabaseDriver, plan: HighlightImportPlan,
  existing: Map<string, HighlightSourceEntry>, candidates: PlannedHighlight[]) {
  const taken = plan.sections.flatMap(({ nodeId }) => readPlacedHighlights(driver, nodeId));
  const covered = new Set<PlannedHighlight>();
  // The longest first, so that of two versions of one highlight the shorter is the one left out.
  const found = findPassagesOfBook(plan, existing, taken, candidates)
    .sort((left, right) => right.candidate.entry.text.length - left.candidate.entry.text.length);
  for (const { candidate, passage } of found) {
    const same = taken.find((item) => within(passage, item) || (item.id.startsWith(HIGHLIGHT_FILE_ID_PREFIX) && within(item, passage)));
    if (same && dropRepeated(driver, plan, candidate, same)) covered.add(candidate);
    else if (same) candidate.passage = passage;
    else if (!taken.some((item) => overlapping(item, passage))) {
      candidate.passage = passage;
      taken.push({ from: passage.from, id: candidate.nodeId, nodeId: passage.nodeId, planned: candidate, to: passage.to });
    }
  }
  plan.highlights = candidates.filter((candidate) => !covered.has(candidate));
}

/** Sorts the file's highlights into those the book has, those in Trash and the new ones, which are returned. */
function sortFileEntries(driver: DatabaseDriver, plan: HighlightImportPlan, existing: Map<string, HighlightSourceEntry>,
  input: { book: HighlightSourceBook; movingIds: Set<string>; targetNodeId: string }) {
  const kindleTopicId = kindleBookTopicId(input.book.bookLine);
  const isKindleCopyOfBook = createKindleCopyFilter(driver, { identities: input.book.entries.map(({ identity }) => identity),
    linking: input.movingIds.size > 0, targetNodeId: input.targetNodeId, topicId: kindleTopicId });
  return input.book.entries.flatMap((entry): PlannedHighlight[] => {
    const state = readEntryState(driver, { identity: entry.identity, isKindleCopyOfBook, kindleTopicId, targetNodeId: input.targetNodeId });
    if (state.status === 'new') return [{ entry, nodeId: state.nodeId, passage: null }];
    if (state.status === 'trashed') plan.trashedCount += 1;
    else {
      if (!input.movingIds.has(state.nodeId)) plan.alreadyImportedCount += 1;
      existing.set(state.nodeId, entry);
      planNote(driver, plan, state.nodeId, entry.note);
    }
    return [];
  });
}

/** Plans what a book gains: the new highlights of a file, those waiting in its Kindle topic, or both. */
export function planHighlightImport(driver: DatabaseDriver, input: {
  book?: HighlightSourceBook | null; kindleTopicId?: string | null; targetNodeId: string;
}) {
  const target = readHighlightImportTarget(driver, input.targetNodeId);
  if (!target) return null;
  const kindleTopicId = input.kindleTopicId ?? null;
  const plan: HighlightImportPlan = { ...target, alreadyImportedCount: 0, highlights: [], keptNoteCount: 0, kindleTopicId,
    leftBehind: [], notes: [], samePlaceCount: 0, trashedCount: 0 };
  const moving = (kindleTopicId ? readKindleTopicHighlights(driver, kindleTopicId) : [])
    .map(({ entry, nodeId, untouched }): PlannedHighlight => ({ entry, moving: { untouched }, nodeId, passage: null }));
  const movingIds = new Set(moving.map(({ nodeId }) => nodeId));
  if (moving.length > 0) plan.bodyHash = hashTextBody(JSON.stringify([target.bodyHash, ...movingIds]));
  const existing = new Map<string, HighlightSourceEntry>();
  const added = input.book ? sortFileEntries(driver, plan, existing, { book: input.book, movingIds, targetNodeId: input.targetNodeId }) : [];
  placeHighlights(driver, plan, existing, [...moving, ...added]);
  return plan;
}
