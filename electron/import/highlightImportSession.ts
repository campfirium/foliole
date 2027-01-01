import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';

import { dialog, type BrowserWindow } from 'electron';

import { applyHighlightImport } from '../../lib/core/database/importHighlightsApply.js';
import { planHighlightImport } from '../../lib/core/database/importHighlightsPlan.js';
import { canReceiveHighlights } from '../../lib/core/database/importHighlightsTarget.js';
import { findHighlightSourceBookByTitle, groupHighlightSourceBooks, type HighlightSourceBook } from '../../lib/core/import/highlightSourceBooks.js';
import { isKindleClippings, parseKindleClippings } from '../../lib/core/import/kindleClippings.js';
import type {
  NativeHighlightImportPick, NativeHighlightImportPreviewResult, NativeHighlightImportRunResult
} from '../../lib/platform/nativeHighlightImportContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadOrCreateDesktopHostName } from '../database/hostProfile.js';
import { flushNodeSyncVersionWithDriver } from '../database/nodeSyncVersions.js';
import { rethrowImportAccessError } from '../ipc/importAccessError.js';
import { persistSecurityScopedBookmark, shouldRequestSecurityScopedBookmarks } from '../securityScopedBookmarks.js';

const MAX_SOURCE_BYTES = 32 * 1024 * 1024;

/** One file at a time: opening another one replaces it. */
let held: { books: HighlightSourceBook[]; id: string } | null = null;

const heldBook = (sourceId: string, index: number) => (held?.id === sourceId ? held.books[index] ?? null : null);

export function releaseHighlightImportSource(sourceId: string) {
  if (held?.id === sourceId) held = null;
  return null;
}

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

/** Null when the file cannot be a clippings file at all. */
async function readClippings(filePath: string) {
  const file = await open(filePath, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_SOURCE_BYTES) return null;
    return (await file.readFile()).toString('utf8');
  } finally {
    await file.close();
  }
}

function readTarget(nodeId: string) {
  const { driver } = openDatabaseConnection();
  if (!canReceiveHighlights(driver, nodeId)) return null;
  return driver.queryOne<{ title: string }>('SELECT title FROM nodes WHERE id = ?', [nodeId]);
}

export function loadHighlightImportActionState(nodeId: string) {
  return runWithDatabaseConnectionOwner(() => ({ available: readTarget(nodeId) !== null }));
}

export async function pickHighlightImportSource(nodeId: string, window: BrowserWindow | null): Promise<NativeHighlightImportPick> {
  const target = await runWithDatabaseConnectionOwner(() => readTarget(nodeId));
  if (!target) return { status: 'target_unsupported' };
  const filePath = await pickFile(window);
  if (!filePath) return { status: 'cancelled' };
  const text = await readClippings(filePath).catch(rethrowImportAccessError);
  if (text === null || !isKindleClippings(text)) return { status: 'not_clippings' };
  const { limitReachedByBook, records } = parseKindleClippings(text);
  const books = groupHighlightSourceBooks(records);
  held = { books, id: randomUUID() };
  return {
    source: {
      books: books.map(({ author, bookLine, entries, title }) => ({
        author, highlight_count: entries.length, limit_reached_count: limitReachedByBook.get(bookLine) ?? 0, title
      })),
      file_name: path.basename(filePath),
      source_id: held.id,
      suggested_book_index: findHighlightSourceBookByTitle(books, target.title)
    },
    status: 'ready'
  };
}

export function previewHighlightImport(input: { bookIndex: number; nodeId: string; sourceId: string }) {
  const book = heldBook(input.sourceId, input.bookIndex);
  return runWithDatabaseConnectionOwner((): NativeHighlightImportPreviewResult => {
    if (!book) return { status: 'source_released' };
    const plan = planHighlightImport(openDatabaseConnection().driver, { book, targetNodeId: input.nodeId });
    if (!plan) return { status: 'target_unsupported' };
    const placed = plan.highlights.filter(({ passage }) => passage).length;
    return {
      preview: {
        already_imported_count: plan.alreadyImportedCount,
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

function writeHighlights(book: HighlightSourceBook, input: RunInput) {
  const { driver, sqlite } = openDatabaseConnection();
  const importedAt = new Date().toISOString();
  const hostName = loadOrCreateDesktopHostName(importedAt);
  // Reserve the SQLite writer before the plan is read again, so nothing can change in between.
  return sqlite.transaction(() => {
    const result = applyHighlightImport(driver, { book, expectedBodyHash: input.expectedBodyHash, importedAt,
      includeUnplaced: input.includeUnplaced, targetNodeId: input.nodeId });
    if (result.status !== 'imported') return result;
    const changed = [...result.addedNodeIds, ...result.notedNodeIds];
    if (changed.length === 0) return { ...result, unplacedCount: 0 };
    for (const nodeId of new Set([input.nodeId, ...result.parentNodeIds, ...changed])) flushNodeSyncVersionWithDriver(driver, nodeId, hostName, importedAt);
    const unplaced = driver.queryOne<{ count: number }>(
      `SELECT count(*) AS count FROM nodes WHERE id IN (SELECT value FROM json_each(?))
         AND json_extract(anchor_link, '$.locator') IS NULL`, [JSON.stringify(result.addedNodeIds)]);
    return { ...result, unplacedCount: unplaced?.count ?? 0 };
  }).immediate();
}

export function runHighlightImport(input: RunInput) {
  const book = heldBook(input.sourceId, input.bookIndex);
  return runWithDatabaseConnectionOwner((): { changedNodeIds: string[]; result: NativeHighlightImportRunResult } => {
    if (!book) return { changedNodeIds: [], result: { status: 'source_released' } };
    const written = writeHighlights(book, input);
    if (written.status !== 'imported') return { changedNodeIds: [], result: { status: 'target_changed' } };
    releaseHighlightImportSource(input.sourceId);
    const { addedNodeIds, notedNodeIds, tooLongCount, unplacedCount } = written;
    return {
      changedNodeIds: [...written.parentNodeIds, ...addedNodeIds, ...notedNodeIds],
      result: { added_count: addedNodeIds.length, note_count: notedNodeIds.length,
        status: 'imported', too_long_count: tooLongCount, unplaced_count: unplacedCount }
    };
  });
}
