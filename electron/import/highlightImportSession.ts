import path from 'node:path';

import { dialog, type BrowserWindow } from 'electron';

import { createBookTextSampler, orderBooksByLikelihood } from '../../lib/core/database/highlightBookOrder.js';
import { kindleBookTopicId } from '../../lib/core/database/importHighlightsIdentity.js';
import { planHighlightImport } from '../../lib/core/database/importHighlightsPlan.js';
import { canReceiveHighlights } from '../../lib/core/database/importHighlightsTarget.js';
import { readKindleBookTopic } from '../../lib/core/database/kindleBookHighlights.js';
import { findHighlightSourceBookByTitle, type HighlightSourceBook } from '../../lib/core/import/highlightSourceBooks.js';
import type {
  NativeHighlightImportPick, NativeHighlightImportPreviewResult, NativeHighlightImportRunResult
} from '../../lib/platform/nativeHighlightImportContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { rethrowImportAccessError } from '../ipc/importAccessError.js';
import { persistSecurityScopedBookmark, shouldRequestSecurityScopedBookmarks } from '../securityScopedBookmarks.js';

import {
  type HeldHighlightBook, heldHighlightBook, holdHighlightImportSource, releaseHighlightImportSource, reorderHeldBooks
} from './highlightImportSource.js';
import { writeBookHighlights } from './highlightImportWrite.js';

async function pickFile(window: BrowserWindow | null) {
  const options = {
    filters: [{ extensions: ['txt'], name: 'Kindle My Clippings' }],
    properties: ['openFile' as const],
    securityScopedBookmarks: shouldRequestSecurityScopedBookmarks()
  };
  const selection = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
  const filePath = selection.canceled ? undefined : selection.filePaths[0];
  if (filePath) persistSecurityScopedBookmark(filePath, selection.bookmarks?.[0]);
  return filePath ?? null;
}

function readTarget(nodeId: string) {
  const { driver } = openDatabaseConnection();
  if (!canReceiveHighlights(driver, nodeId)) return null;
  return driver.queryOne<{ title: string }>('SELECT title FROM nodes WHERE id = ?', [nodeId]);
}

export function loadHighlightImportActionState(nodeId: string) {
  return runWithDatabaseConnectionOwner(() => ({ available: readTarget(nodeId) !== null }));
}

/** The likeliest books first. Their text is only looked at when no title settles it. */
async function orderBooks(books: HeldHighlightBook[], nodeId: string, title: string) {
  const found: number[] = [];
  if (findHighlightSourceBookByTitle(books, title) === null) {
    const sample = await runWithDatabaseConnectionOwner(() => createBookTextSampler(openDatabaseConnection().driver, nodeId));
    for (const book of books) {
      found.push(sample(book));
      await new Promise(setImmediate);
    }
  }
  return orderBooksByLikelihood(books, title, found);
}

export async function pickHighlightImportSource(nodeId: string, window: BrowserWindow | null): Promise<NativeHighlightImportPick> {
  const target = await runWithDatabaseConnectionOwner(() => readTarget(nodeId));
  if (!target) return { status: 'target_unsupported' };
  const filePath = await pickFile(window);
  if (!filePath) return { status: 'cancelled' };
  const held = await holdHighlightImportSource(filePath).catch(rethrowImportAccessError);
  if (!held) return { status: 'not_clippings' };
  const books = await orderBooks(held.books, nodeId, target.title);
  reorderHeldBooks(held.id, books);
  return {
    source: {
      books: books.map(({ author, entries, limitReachedCount, title }) => ({
        author, highlight_count: entries.length, limit_reached_count: limitReachedCount, title
      })),
      file_name: path.basename(filePath),
      source_id: held.id,
      suggested_book_index: findHighlightSourceBookByTitle(books, target.title)
    },
    status: 'ready'
  };
}

/** Highlights of the book that were imported without its text come over when they are imported here. */
const readKindleTopicOf = (book: HighlightSourceBook) => readKindleBookTopic(openDatabaseConnection().driver, kindleBookTopicId(book.bookLine));

export function previewHighlightImport(input: { bookIndex: number; nodeId: string; sourceId: string }) {
  const book = heldHighlightBook(input.sourceId, input.bookIndex);
  return runWithDatabaseConnectionOwner((): NativeHighlightImportPreviewResult => {
    if (!book) return { status: 'source_released' };
    const { driver } = openDatabaseConnection();
    const plan = planHighlightImport(driver, { book, kindleTopicId: readKindleTopicOf(book), targetNodeId: input.nodeId });
    if (!plan) return { status: 'target_unsupported' };
    const placed = plan.highlights.filter(({ passage }) => passage).length;
    return {
      preview: {
        already_imported_count: plan.alreadyImportedCount + plan.leftBehind.length,
        body_hash: plan.bodyHash,
        kept_note_count: plan.keptNoteCount,
        note_count: plan.notes.length,
        placed_count: placed,
        same_place_count: plan.samePlaceCount,
        trashed_count: plan.trashedCount,
        unplaced_count: plan.highlights.length - placed
      },
      status: 'ready'
    };
  });
}

interface RunInput {
  bookIndex: number;
  expectedBodyHash: string;
  includeUnplaced: boolean;
  nodeId: string;
  sourceId: string;
}

export function runHighlightImport(input: RunInput) {
  const book = heldHighlightBook(input.sourceId, input.bookIndex);
  return runWithDatabaseConnectionOwner((): { changedNodeIds: string[]; result: NativeHighlightImportRunResult } => {
    if (!book) return { changedNodeIds: [], result: { status: 'source_released' } };
    const written = writeBookHighlights({ book, expectedBodyHash: input.expectedBodyHash, includeUnplaced: input.includeUnplaced,
      kindleTopicId: readKindleTopicOf(book), targetNodeId: input.nodeId });
    if (written.status !== 'imported') return { changedNodeIds: [], result: { status: 'target_changed' } };
    releaseHighlightImportSource(input.sourceId);
    return {
      changedNodeIds: written.changedNodeIds,
      result: { added_count: written.addedNodeIds.length + written.movedNodeIds.length, note_count: written.notedNodeIds.length,
        status: 'imported', too_long_count: written.tooLongCount, unplaced_count: written.unplacedCount }
    };
  });
}
