import { parseExcerptAnnotationContent } from '../annotations/textAnnotationContent.js';
import { placeInBook, type PlacementReference } from '../import/bookPlacement.js';
import { type BookPassage, type BookTextIndex, indexBookText, positionOf } from '../import/bookTextIndex.js';
import type { HighlightSourceBook, HighlightSourceEntry } from '../import/highlightSourceBooks.js';

import { parseStoredAnchorLink } from './anchorLinkCodec.js';
import type { DatabaseDriver } from './driver.js';
import { HIGHLIGHT_FILE_ID_PREFIX } from './importHighlightsIdentity.js';
import { type HighlightImportTarget, readHighlightImportTarget } from './importHighlightsTarget.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { hashTextBody } from './textBodyHash.js';

/** Each permanent deletion can use up one id for as long as its deletion record exists. */
const ID_ATTEMPTS = 32;

export interface PlannedHighlight {
  entry: HighlightSourceEntry;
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
  notes: PlannedNote[];
  /** Highlights of the file left out because another one of them already covers that place in the text. */
  samePlaceCount: number;
  sections: HighlightImportTarget['sections'];
  trashedCount: number;
}

type EntryState = { nodeId: string; status: 'existing' | 'new' | 'trashed' };

interface ChildHighlight {
  from: number;
  id: string;
  /** The book's text it is in: one place is a range in one of them. */
  nodeId: string;
  planned?: PlannedHighlight;
  to: number;
}

/** The topic is part of the id, so what was imported into one topic never counts as imported into another. */
function importedNodeIds(targetNodeId: string, identity: string) {
  const base = `${HIGHLIGHT_FILE_ID_PREFIX}${hashTextBody(JSON.stringify([targetNodeId, identity])).slice(0, 40)}`;
  return Array.from({ length: ID_ATTEMPTS }, (_, attempt) => (attempt === 0 ? base : `${base}-${attempt + 1}`));
}

function readEntryState(driver: DatabaseDriver, targetNodeId: string, identity: string): EntryState {
  const ids = importedNodeIds(targetNodeId, identity);
  const list = JSON.stringify(ids);
  const rows = driver.queryAll<{ deleted_at: string | null; id: string }>(
    'SELECT id, deleted_at FROM nodes WHERE id IN (SELECT value FROM json_each(?))', [list]);
  // Any copy still there counts, including one made after an earlier copy was permanently deleted.
  const live = rows.find((row) => row.deleted_at === null);
  if (live) return { nodeId: live.id, status: 'existing' };
  if (rows[0]) return { nodeId: rows[0].id, status: 'trashed' };
  const deleted = new Set(driver.queryAll<{ node_id: string }>(
    'SELECT node_id FROM node_sync_tombstones WHERE node_id IN (SELECT value FROM json_each(?))', [list]).map((row) => row.node_id));
  const nodeId = ids.find((id) => !deleted.has(id));
  if (!nodeId) throw new Error('import_highlights_identity_exhausted');
  return { nodeId, status: 'new' };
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

const placeNumber = ({ location, page }: HighlightSourceEntry, scale: 'location' | 'page') => (
  scale === 'location' ? location?.start ?? null : page !== null && /^\d+$/u.test(page) ? Number(page) : null
);

/** What was imported earlier and still has its place tells where the places around it are. */
function readReferences(index: BookTextIndex, existing: Map<string, HighlightSourceEntry>, taken: ChildHighlight[],
  scale: 'location' | 'page'): PlacementReference[] {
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

function findPassagesOfBook(plan: HighlightImportPlan, book: HighlightSourceBook, existing: Map<string, HighlightSourceEntry>,
  taken: ChildHighlight[], candidates: PlannedHighlight[]) {
  const wanted = candidates.filter(({ entry }) => entry.kind === 'highlight');
  if (wanted.length === 0) return [];
  const scale = book.entries.some(({ location }) => location) ? 'location' : 'page';
  const index = indexBookText(plan.sections);
  const passages = placeInBook(index, wanted.map(({ entry }) => ({ place: placeNumber(entry, scale), text: entry.text })),
    { known: readReferences(index, existing, taken, scale), scale });
  return wanted.flatMap((candidate, at) => (passages[at] ? [{ candidate, passage: passages[at] }] : []));
}

/** One place in the text holds one highlight, whether it was there before or comes from the same file. */
function placeHighlights(driver: DatabaseDriver, plan: HighlightImportPlan, book: HighlightSourceBook,
  existing: Map<string, HighlightSourceEntry>, candidates: PlannedHighlight[]) {
  const taken = plan.sections.flatMap(({ nodeId }) => readPlacedHighlights(driver, nodeId));
  const covered = new Set<PlannedHighlight>();
  // The longest first, so that of two versions of one highlight the shorter is the one left out.
  const found = findPassagesOfBook(plan, book, existing, taken, candidates)
    .sort((left, right) => right.candidate.entry.text.length - left.candidate.entry.text.length);
  for (const { candidate, passage } of found) {
    const same = taken.find((item) => within(passage, item) || (item.id.startsWith(HIGHLIGHT_FILE_ID_PREFIX) && within(item, passage)));
    if (same?.planned) {
      plan.samePlaceCount += 1;
      same.planned.entry = { ...same.planned.entry, note: same.planned.entry.note ?? candidate.entry.note };
    } else if (same) {
      plan.alreadyImportedCount += 1;
      planNote(driver, plan, same.id, candidate.entry.note);
    }
    if (same) covered.add(candidate);
    else if (!taken.some((item) => overlapping(item, passage))) {
      candidate.passage = passage;
      taken.push({ from: passage.from, id: candidate.nodeId, nodeId: passage.nodeId, planned: candidate, to: passage.to });
    }
  }
  plan.highlights = candidates.filter((candidate) => !covered.has(candidate));
}

export function planHighlightImport(driver: DatabaseDriver, input: { book: HighlightSourceBook; targetNodeId: string }) {
  const target = readHighlightImportTarget(driver, input.targetNodeId);
  if (!target) return null;
  const plan: HighlightImportPlan = {
    ...target, alreadyImportedCount: 0, highlights: [], keptNoteCount: 0, notes: [], samePlaceCount: 0, trashedCount: 0
  };
  const candidates: PlannedHighlight[] = [];
  const existing = new Map<string, HighlightSourceEntry>();
  for (const entry of input.book.entries) {
    const state = readEntryState(driver, input.targetNodeId, entry.identity);
    if (state.status === 'trashed') plan.trashedCount += 1;
    if (state.status === 'new') candidates.push({ entry, nodeId: state.nodeId, passage: null });
    if (state.status !== 'existing') continue;
    existing.set(state.nodeId, entry);
    plan.alreadyImportedCount += 1;
    planNote(driver, plan, state.nodeId, entry.note);
  }
  placeHighlights(driver, plan, input.book, existing, candidates);
  return plan;
}
