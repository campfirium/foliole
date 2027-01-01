import { formatHighlightCardContent, parseExcerptAnnotationContent } from '../annotations/textAnnotationContent.js';
import type { HighlightSourceBook, HighlightSourceEntry } from '../import/highlightSourceBooks.js';
import { NODE_TITLE_MAX_CHARS, normalizeNodeTitle } from '../nodes/nodeTitleBudget.js';

import { parseStoredAnchorLink } from './anchorLinkCodec.js';
import type { DatabaseDriver } from './driver.js';
import { insertImportedHighlightNodes } from './importDerivedHighlights.js';
import { addHighlightNotes, orderAddedHighlights, toUnplacedSource } from './importHighlightsApply.js';
import { createBookRootLookup } from './importHighlightsEntryState.js';
import { firstFreeId, idAttempts, importedHighlightId, kindleBookTopicId, readAttempts } from './importHighlightsIdentity.js';
import { planHighlightImport, type PlannedNote } from './importHighlightsPlan.js';
import { compareSourcePlaces, readKindleBookTopic, sourcePlaceOrder, toSourcePlace } from './kindleBookHighlights.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { upsertNodeSnapshot } from './nodeMutations.js';
import { readParentChildOrder } from './parentChildOrder.js';
import { requireDatabaseHostName } from './syncHostIdentity.js';

const KINDLE_FOLDER_ID = 'node-kindle-folder';
const KINDLE_FOLDER_TITLE = 'Kindle';

export interface KindleBookImportResult {
  addedNodeIds: string[];
  /** Everything that changed, the added highlights included. */
  changedNodeIds: string[];
  tooLongCount: number;
}

/** "The Long Winter (Kindle)", with the brackets that go with the title's own script. */
export function kindleBookTopicTitle(title: string) {
  const suffix = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(title) ? '（Kindle）' : ' (Kindle)';
  const room = NODE_TITLE_MAX_CHARS - suffix.length;
  return `${[...normalizeNodeTitle(title)].slice(0, room).join('').trimEnd()}${suffix}`;
}

function ensureNode(driver: DatabaseDriver, input: {
  importedAt: string; kind: 'folder' | 'topic'; nodeId: string; parentNodeId: string | null; title: string;
}) {
  const { importedAt, ...node } = input;
  upsertNodeSnapshot(driver, { ...node, anchorLink: null, content: '', createdAt: importedAt, hostName: requireDatabaseHostName(driver),
    isTitleManual: true, position: null, reveal: null, updatedAt: importedAt });
  return input.nodeId;
}

/** The folder made for an earlier import, whatever it is called now, or one at the top that has its name. */
function ensureKindleFolder(driver: DatabaseDriver, importedAt: string) {
  const ids = idAttempts(KINDLE_FOLDER_ID);
  const attempts = readAttempts(driver, ids);
  const known = attempts.find(({ deletedAt }) => deletedAt === null)
    ?? driver.queryOne<{ id: string }>(`SELECT id FROM nodes WHERE deleted_at IS NULL AND kind = 'folder' AND parent_id IS NULL
      AND virtual_filter IS NULL AND title = ? COLLATE NOCASE ORDER BY created_at LIMIT 1`, [KINDLE_FOLDER_TITLE]);
  return known ? { created: false, nodeId: known.id } : { created: true, nodeId: ensureNode(driver, { importedAt, kind: 'folder',
    nodeId: firstFreeId(driver, ids, attempts), parentNodeId: null, title: KINDLE_FOLDER_TITLE }) };
}

function ensureKindleTopic(driver: DatabaseDriver, book: HighlightSourceBook, importedAt: string) {
  const topicId = kindleBookTopicId(book.bookLine);
  const live = readKindleBookTopic(driver, topicId);
  if (live) return { createdNodeIds: [], nodeId: live };
  const folder = ensureKindleFolder(driver, importedAt);
  const ids = idAttempts(topicId);
  const nodeId = ensureNode(driver, { importedAt, kind: 'topic', nodeId: firstFreeId(driver, ids, readAttempts(driver, ids)),
    parentNodeId: folder.nodeId, title: kindleBookTopicTitle(book.title) });
  return { createdNodeIds: [folder.nodeId, nodeId], nodeId };
}

/** What the file has that the Kindle topic has not. Highlights that went to Trash with an earlier topic come again. */
function planKindleTopic(driver: DatabaseDriver, book: HighlightSourceBook) {
  const topicId = kindleBookTopicId(book.bookLine);
  const rootOf = createBookRootLookup(driver);
  const isLive = new Map<string, boolean>();
  const inLiveTopic = (nodeId: string) => {
    const root = rootOf(nodeId);
    if (!isLive.has(root)) isLive.set(root, Boolean(driver.queryOne('SELECT 1 FROM nodes WHERE id = ? AND deleted_at IS NULL', [root])));
    return isLive.get(root)!;
  };
  const added: Array<{ entry: HighlightSourceEntry; nodeId: string }> = [];
  const notes: PlannedNote[] = [];
  for (const entry of book.entries) {
    const ids = idAttempts(importedHighlightId(topicId, entry.identity));
    const copies = readAttempts(driver, ids);
    const kept = copies.filter(({ id }) => inLiveTopic(id));
    const live = kept.find(({ deletedAt }) => deletedAt === null);
    if (kept.length === 0) added.push({ entry, nodeId: firstFreeId(driver, ids, copies) });
    else if (live && entry.note) {
      const content = loadNodeBodyResolution(driver, live.id)?.content;
      if (content !== undefined && !parseExcerptAnnotationContent({ content }).note) notes.push({ nodeId: live.id, note: entry.note });
    }
  }
  return { added: added.sort((left, right) => compareSourcePlaces(left.entry, right.entry)), notes };
}

/** How many highlights of the file the book would gain where its highlights are now. */
export function countNewKindleHighlights(driver: DatabaseDriver, book: HighlightSourceBook, destination: string | null) {
  if (destination === null || destination === readKindleBookTopic(driver, kindleBookTopicId(book.bookLine))) {
    return planKindleTopic(driver, book).added.length;
  }
  return planHighlightImport(driver, { book, targetNodeId: destination })?.highlights.length ?? 0;
}

/** Adds a book's new highlights to its Kindle topic, which is made when there is none. */
export function importIntoKindleTopic(driver: DatabaseDriver, input: { book: HighlightSourceBook; importedAt: string }): KindleBookImportResult {
  return driver.transaction(() => {
    const { added, notes } = planKindleTopic(driver, input.book);
    const topic = ensureKindleTopic(driver, input.book, input.importedAt);
    insertImportedHighlightNodes({ budgetFailures: [], driver, importedAt: input.importedAt, parentContent: '', parentNodeId: topic.nodeId,
      highlights: added.map(({ entry, nodeId }) => ({ anchorId: `imported-highlight-${nodeId}`, kind: 'highlight' as const, label: null, nodeId,
        content: formatHighlightCardContent({ note: entry.note, text: entry.text }), ...toUnplacedSource(entry) })) });
    const childIds = new Set(readParentChildOrder(driver, topic.nodeId).childIds);
    const written = added.filter(({ nodeId }) => childIds.has(nodeId));
    orderAddedHighlights(driver, topic.nodeId, written.map(({ entry, nodeId }) => ({ nodeId, start: sourcePlaceOrder(toSourcePlace(entry)) })),
      (nodeId) => sourcePlaceOrder(parseStoredAnchorLink(driver.queryOne<{ anchor_link: string | null }>(
        'SELECT anchor_link FROM nodes WHERE id = ?', [nodeId])?.anchor_link ?? null)?.sourcePlace));
    addHighlightNotes(driver, notes, input.importedAt);
    const addedNodeIds = written.map(({ nodeId }) => nodeId);
    return { addedNodeIds, changedNodeIds: [...topic.createdNodeIds, topic.nodeId, ...addedNodeIds, ...notes.map(({ nodeId }) => nodeId)],
      tooLongCount: added.length - written.length };
  });
}
