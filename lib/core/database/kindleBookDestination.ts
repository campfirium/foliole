import type { HighlightSourceBook } from '../import/highlightSourceBooks.js';

import type { DatabaseDriver } from './driver.js';
import { createBookRootLookup } from './importHighlightsEntryState.js';
import { firstAttemptId, HIGHLIGHT_FILE_ID_PREFIX, importedHighlightId, isKindleBookTopicId, kindleBookTopicId } from './importHighlightsIdentity.js';
import { canReceiveHighlights } from './importHighlightsTarget.js';

interface ImportedRow { [column: string]: unknown; deleted_at: string | null; id: string }

interface RootHighlights { ids: Map<string, boolean>; nodeId: string }

/** Where the highlights of every book already are: for each topic that has some, their first ids and which are live. */
function readImportedByRoot(driver: DatabaseDriver) {
  const rootOf = createBookRootLookup(driver);
  const roots = new Map<string, RootHighlights | null>();
  const rows = driver.queryAll<ImportedRow>('SELECT id, deleted_at FROM nodes WHERE id >= ? AND id < ?',
    [HIGHLIGHT_FILE_ID_PREFIX, `${HIGHLIGHT_FILE_ID_PREFIX}~`]);
  for (const { deleted_at: deletedAt, id } of rows) {
    const nodeId = rootOf(id);
    if (!roots.has(nodeId)) {
      const live = driver.queryOne('SELECT 1 FROM nodes WHERE id = ? AND deleted_at IS NULL', [nodeId]);
      const usable = live && (isKindleBookTopicId(nodeId) || canReceiveHighlights(driver, nodeId));
      roots.set(nodeId, usable ? { ids: new Map(), nodeId } : null);
    }
    const ids = roots.get(nodeId)?.ids;
    const first = firstAttemptId(id);
    ids?.set(first, ids.get(first) === true || deletedAt === null);
  }
  return [...roots.values()].filter((root) => root !== null);
}

/** Counts the book's highlights in one topic; the live ones weigh more than any number in Trash. */
function weigh(root: RootHighlights, ids: string[]) {
  let weight = 0;
  for (const id of ids) {
    const live = root.ids.get(id);
    if (live !== undefined) weight += live ? 1e6 : 1;
  }
  return weight;
}

/**
 * Tells for each book which topic its highlights went to before, or null when it was never imported. Only ids
 * decide: a topic with the same title is not taken for the book.
 */
export function createKindleBookDestinationLookup(driver: DatabaseDriver) {
  const roots = readImportedByRoot(driver);
  return (book: HighlightSourceBook) => {
    const topicId = kindleBookTopicId(book.bookLine);
    const movable = book.entries.map(({ identity }) => importedHighlightId(topicId, identity));
    let best: { nodeId: string; weight: number } | null = null;
    for (const root of roots) {
      const isOwnTopic = firstAttemptId(root.nodeId) === topicId;
      const ids = isOwnTopic || isKindleBookTopicId(root.nodeId) ? movable
        : [...movable, ...book.entries.map(({ identity }) => importedHighlightId(root.nodeId, identity))];
      const weight = weigh(root, ids) + (isOwnTopic ? 0.5 : 0);
      if (weight > (best?.weight ?? 0)) best = { nodeId: root.nodeId, weight };
    }
    return best?.nodeId ?? null;
  };
}
