import { parseExcerptAnnotationContent } from '../annotations/textAnnotationContent.js';
import type { HighlightSourceBook, HighlightSourceEntry } from '../import/highlightSourceBooks.js';

import { parseStoredAnchorLink } from './anchorLinkCodec.js';
import type { DatabaseDriver } from './driver.js';
import { applyImportedHighlightAnchors, type AnchoredImportedHighlightRecord } from './importHighlightAnchors.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { readBodyPartIds } from './partitionedNodeBody.js';
import { hashTextBody } from './textBodyHash.js';

/** Each permanent deletion can use up one id for as long as its deletion record exists. */
const ID_ATTEMPTS = 32;

export interface PlannedHighlight {
  anchored: AnchoredImportedHighlightRecord | null;
  entry: HighlightSourceEntry;
  nodeId: string;
}

export interface PlannedNote {
  nodeId: string;
  note: string;
}

export interface HighlightImportPlan {
  alreadyImportedCount: number;
  bodyHash: string;
  content: string;
  highlights: PlannedHighlight[];
  /** Notes in the file that differ from one the user already has, which stays. */
  keptNoteCount: number;
  notes: PlannedNote[];
  trashedCount: number;
}

type EntryState = { nodeId: string; status: 'existing' | 'new' | 'trashed' };

interface ChildHighlight {
  from: number;
  id: string;
  to: number;
}

/** The topic is part of the id, so what was imported into one topic never counts as imported into another. */
function importedNodeIds(targetNodeId: string, identity: string) {
  const base = `node-source-highlight-${hashTextBody(JSON.stringify([targetNodeId, identity])).slice(0, 40)}`;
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
      ? [{ from: locator.from, id: row.id, to: locator.to }] : [];
  });
}

function locateHighlights(content: string, planned: PlannedHighlight[]) {
  const located = applyImportedHighlightAnchors({
    content,
    highlights: planned.filter(({ entry }) => entry.kind === 'highlight')
      .map(({ entry, nodeId }) => ({ content: entry.text, label: null, nodeId }))
  }).highlights;
  return new Map(located.map((highlight) => [highlight.nodeId, highlight]));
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

/** Chapters, books made of chapters and PDFs show their text elsewhere than in this topic's own body. */
function isSingleTextTopic(driver: DatabaseDriver, nodeId: string) {
  return !driver.queryOne(
    `SELECT 1 FROM nodes n JOIN nodes parent ON parent.id = n.parent_id WHERE n.id = ? AND parent.kind = 'topic'
     UNION ALL
     SELECT 1 FROM nodes WHERE parent_id = ? AND kind = 'topic' AND anchor_link IS NULL AND deleted_at IS NULL
     UNION ALL
     SELECT 1 FROM import_sources WHERE latest_node_id = ? AND lower(source_kind) = 'pdf' LIMIT 1`, [nodeId, nodeId, nodeId]);
}

export function readHighlightImportTarget(driver: DatabaseDriver, nodeId: string) {
  const row = driver.queryOne<{ anchor_link: string | null; kind: string }>(
    'SELECT kind, anchor_link FROM nodes WHERE id = ? AND deleted_at IS NULL', [nodeId]);
  if (row?.kind !== 'topic' || row.anchor_link || !isSingleTextTopic(driver, nodeId)) return null;
  // Highlights belong to the part that shows them, which a long book needs its own lookup for.
  if (readBodyPartIds(driver, nodeId).length > 0) return null;
  const content = loadNodeBodyResolution(driver, nodeId)?.content;
  return content?.trim() ? { bodyHash: hashTextBody(content), content } : null;
}

export function planHighlightImport(driver: DatabaseDriver, input: { book: HighlightSourceBook; targetNodeId: string }) {
  const target = readHighlightImportTarget(driver, input.targetNodeId);
  if (!target) return null;
  const plan: HighlightImportPlan = {
    ...target, alreadyImportedCount: 0, highlights: [], keptNoteCount: 0, notes: [], trashedCount: 0
  };
  const candidates: PlannedHighlight[] = [];
  for (const entry of input.book.entries) {
    const state = readEntryState(driver, input.targetNodeId, entry.identity);
    if (state.status === 'trashed') plan.trashedCount += 1;
    if (state.status === 'new') candidates.push({ anchored: null, entry, nodeId: state.nodeId });
    if (state.status !== 'existing') continue;
    plan.alreadyImportedCount += 1;
    planNote(driver, plan, state.nodeId, entry.note);
  }
  const located = locateHighlights(target.content, candidates);
  const placed = readPlacedHighlights(driver, input.targetNodeId);
  for (const candidate of candidates) {
    const anchored = located.get(candidate.nodeId) ?? null;
    const covering = anchored && placed.find((item) => item.from <= anchored.from! && item.to >= anchored.to!);
    if (covering) {
      plan.alreadyImportedCount += 1;
      planNote(driver, plan, covering.id, candidate.entry.note);
      continue;
    }
    const overlaps = anchored && placed.some((item) => item.from < anchored.to! && item.to > anchored.from!);
    plan.highlights.push({ ...candidate, anchored: overlaps ? null : anchored });
  }
  return plan;
}
