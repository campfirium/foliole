import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

import { groupHighlightSourceBooks, type HighlightSourceBook } from '../../lib/core/import/highlightSourceBooks.js';
import { isKindleClippings, parseKindleClippings } from '../../lib/core/import/kindleClippings.js';

const MAX_SOURCE_BYTES = 32 * 1024 * 1024;
/** Enough clippings to tell the file from any other text without reading a whole book. */
const PROBE_BYTES = 256 * 1024;

export interface HeldHighlightBook extends HighlightSourceBook {
  /** Where the book's last clipping is in the file, which is only ever appended to. */
  lastOrder: number;
  limitReachedCount: number;
}

/** One file at a time: opening another one replaces it. */
let held: { books: HeldHighlightBook[]; id: string } | null = null;

export const heldHighlightBook = (sourceId: string, index: number) => (held?.id === sourceId ? held.books[index] ?? null : null);

export function releaseHighlightImportSource(sourceId: string) {
  if (held?.id === sourceId) held = null;
  return null;
}

/** Puts the held books in another order, which is then the one they are numbered in. */
export function reorderHeldBooks(sourceId: string, books: HeldHighlightBook[]) {
  if (held?.id === sourceId) held = { ...held, books };
}

/** Null when the file is not a regular one or larger than `maxBytes`. */
async function readText(filePath: string, limit: { maxBytes: number } | { headBytes: number }) {
  const file = await open(filePath, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile()) return null;
    if ('maxBytes' in limit) return stat.size > limit.maxBytes ? null : (await file.readFile()).toString('utf8');
    const head = Buffer.alloc(Math.min(stat.size, limit.headBytes));
    const { bytesRead } = await file.read(head, 0, head.length, 0);
    return head.subarray(0, bytesRead).toString('utf8');
  } finally {
    await file.close();
  }
}

/** Whether a chosen text is the file a Kindle keeps its highlights in. One that cannot be read fails later, as a text. */
export async function isKindleClippingsFile(filePath: string) {
  try {
    const head = await readText(filePath, { headBytes: PROBE_BYTES });
    return head !== null && isKindleClippings(head);
  } catch {
    return false;
  }
}

/** Reads and keeps the file's books; null when it is not a clippings file. */
export async function holdHighlightImportSource(filePath: string) {
  const text = await readText(filePath, { maxBytes: MAX_SOURCE_BYTES });
  if (text === null || !isKindleClippings(text)) return null;
  const { limitReachedByBook, records } = parseKindleClippings(text);
  const lastOrders = new Map(records.map(({ bookLine, order }) => [bookLine, order]));
  const books = groupHighlightSourceBooks(records).map((book): HeldHighlightBook => ({
    ...book, lastOrder: lastOrders.get(book.bookLine) ?? 0, limitReachedCount: limitReachedByBook.get(book.bookLine) ?? 0
  }));
  held = { books, id: randomUUID() };
  return held;
}
