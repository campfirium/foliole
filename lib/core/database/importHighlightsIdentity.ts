import type { DatabaseDriver } from './driver.js';
import { hashTextBody } from './textBodyHash.js';

/** Starts the id of every excerpt made from a highlight file such as a Kindle's My Clippings.txt. */
export const HIGHLIGHT_FILE_ID_PREFIX = 'node-source-highlight-';
/** Starts the id of every topic that holds the highlights of one Kindle book without its text. */
const KINDLE_BOOK_ID_PREFIX = 'node-kindle-book-';
/** Each permanent deletion can use up one id for as long as its deletion record exists. */
const ID_ATTEMPTS = 32;
const ATTEMPT_SUFFIX = /-\d{1,2}$/u;

/** The same id on every computer of the user, and the ones to take after it was permanently deleted. */
export function idAttempts(base: string) {
  return Array.from({ length: ID_ATTEMPTS }, (_, attempt) => (attempt === 0 ? base : `${base}-${attempt + 1}`));
}

export function firstAttemptId(nodeId: string) {
  return nodeId.replace(ATTEMPT_SUFFIX, '');
}

/** The topic is part of the id, so what was imported into one topic never counts as imported into another. */
export function importedHighlightId(topicId: string, identity: string) {
  return `${HIGHLIGHT_FILE_ID_PREFIX}${hashTextBody(JSON.stringify([topicId, identity])).slice(0, 40)}`;
}

/** Made from the whole line that names the book, so that neither renaming nor moving the topic matters. */
export function kindleBookTopicId(bookLine: string) {
  return `${KINDLE_BOOK_ID_PREFIX}${hashTextBody(bookLine).slice(0, 40)}`;
}

export const isKindleBookTopicId = (nodeId: string) => nodeId.startsWith(KINDLE_BOOK_ID_PREFIX);

export interface NodeAttempt { deletedAt: string | null; id: string; parentId: string | null }

export function readAttempts(driver: DatabaseDriver, ids: string[]): NodeAttempt[] {
  return driver.queryAll<{ deletedAt: string | null; id: string; parentId: string | null }>(
    'SELECT id, parent_id AS parentId, deleted_at AS deletedAt FROM nodes WHERE id IN (SELECT value FROM json_each(?))',
    [JSON.stringify(ids)]);
}

/** The first id that neither a topic nor a deletion record holds. */
export function firstFreeId(driver: DatabaseDriver, ids: string[], attempts: NodeAttempt[]) {
  const taken = new Set(driver.queryAll<{ node_id: string }>(
    'SELECT node_id FROM node_sync_tombstones WHERE node_id IN (SELECT value FROM json_each(?))', [JSON.stringify(ids)])
    .map((row) => row.node_id));
  for (const { id } of attempts) taken.add(id);
  const free = ids.find((id) => !taken.has(id));
  if (!free) throw new Error('import_highlights_identity_exhausted');
  return free;
}
