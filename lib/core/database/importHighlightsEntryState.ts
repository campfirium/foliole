import type { DatabaseDriver } from './driver.js';
import { firstFreeId, idAttempts, importedHighlightId, type NodeAttempt, readAttempts } from './importHighlightsIdentity.js';

export type HighlightEntryState = { nodeId: string; status: 'existing' | 'new' | 'trashed' };

/** Finds the topic at the top of a book for anything inside it; remembers what it has looked up. */
export function createBookRootLookup(driver: DatabaseDriver) {
  const known = new Map<string, string>();
  const rootOf = (nodeId: string): string => {
    const cached = known.get(nodeId);
    if (cached) return cached;
    const parent = driver.queryOne<{ id: string }>(`SELECT parent.id FROM nodes n JOIN nodes parent ON parent.id = n.parent_id
      WHERE n.id = ? AND parent.kind = 'topic'`, [nodeId]);
    const root = parent ? rootOf(parent.id) : nodeId;
    known.set(nodeId, root);
    return root;
  };
  return rootOf;
}

/**
 * Tells whether a highlight with an id from the Kindle topic belongs to this book: it was moved here, or it still is
 * in that topic. One the user put in Trash there stays left out once the two are linked, but not when it only
 * went to Trash together with the topic.
 */
export function createKindleCopyFilter(driver: DatabaseDriver, input: {
  identities: string[]; linking: boolean; targetNodeId: string; topicId: string;
}) {
  const rootOf = createBookRootLookup(driver);
  const topics = new Map(readAttempts(driver, idAttempts(input.topicId)).map((topic) => [topic.id, topic.deletedAt]));
  if (topics.size === 0) return (copy: NodeAttempt) => rootOf(copy.id) === input.targetNodeId;
  const copies = input.identities.flatMap((identity) => readAttempts(driver, idAttempts(importedHighlightId(input.topicId, identity))));
  const linked = input.linking || copies.some(({ deletedAt, id }) => deletedAt === null && rootOf(id) === input.targetNodeId);
  return (copy: NodeAttempt) => {
    const root = rootOf(copy.id);
    if (root === input.targetNodeId) return true;
    const topicDeletedAt = topics.get(root);
    if (topicDeletedAt === undefined) return false;
    return copy.deletedAt === null ? topicDeletedAt === null : linked && copy.deletedAt !== topicDeletedAt;
  };
}

/** Whether the book already has a highlight of the file, under the id it gets here or the one of the Kindle topic. */
export function readEntryState(driver: DatabaseDriver, input: {
  identity: string;
  isKindleCopyOfBook: (copy: NodeAttempt) => boolean;
  kindleTopicId: string;
  targetNodeId: string;
}): HighlightEntryState {
  const ownIds = idAttempts(importedHighlightId(input.targetNodeId, input.identity));
  const own = readAttempts(driver, ownIds);
  const copies = [...own, ...readAttempts(driver, idAttempts(importedHighlightId(input.kindleTopicId, input.identity)))
    .filter(input.isKindleCopyOfBook)];
  // Any copy still there counts, including one made after an earlier copy was permanently deleted.
  const live = copies.find(({ deletedAt }) => deletedAt === null);
  if (live) return { nodeId: live.id, status: 'existing' };
  if (copies[0]) return { nodeId: copies[0].id, status: 'trashed' };
  return { nodeId: firstFreeId(driver, ownIds, own), status: 'new' };
}
