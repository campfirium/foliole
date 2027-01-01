import { isKindleBookTopicId } from '../../lib/core/database/importHighlightsIdentity.js';
import { planHighlightImport } from '../../lib/core/database/importHighlightsPlan.js';
import { createKindleBookDestinationLookup } from '../../lib/core/database/kindleBookDestination.js';
import { countNewKindleHighlights, importIntoKindleTopic } from '../../lib/core/database/kindleBookImport.js';
import type {
  NativeKindleBookImportList, NativeKindleBookImportResult, NativeKindleImportBook
} from '../../lib/platform/nativeKindleImportContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { logMainProcessOperationFailure } from '../diagnostics/mainProcessDiagnostics.js';
import { rethrowImportAccessError } from '../ipc/importAccessError.js';
import { assertAuthorizedImportFilePath } from '../ipc/importPathAuthorization.js';

import { type HeldHighlightBook, heldHighlightBook, holdHighlightImportSource, releaseHighlightImportSource } from './highlightImportSource.js';
import { writeBookHighlights, writeWithSyncVersions } from './highlightImportWrite.js';

const isOriginal = (destination: string | null): destination is string => destination !== null && !isKindleBookTopicId(destination);

/** Lists the books that would gain something, the most recently read first. */
export async function loadKindleImportBooks(filePath: string): Promise<NativeKindleBookImportList> {
  const held = await assertAuthorizedImportFilePath(filePath).then(holdHighlightImportSource).catch(rethrowImportAccessError);
  if (!held) return { status: 'not_clippings' };
  const destinationOf = await runWithDatabaseConnectionOwner(() => createKindleBookDestinationLookup(openDatabaseConnection().driver));
  const books: Array<{ book: NativeKindleImportBook; lastOrder: number }> = [];
  let importedBefore = false;
  for (const [index, book] of held.books.entries()) {
    // One book at a time, so that a long list does not hold up the rest of the app.
    await runWithDatabaseConnectionOwner(() => {
      const destination = destinationOf(book);
      importedBefore ||= destination !== null;
      const count = countNewKindleHighlights(openDatabaseConnection().driver, book, destination);
      if (count > 0) books.push({ lastOrder: book.lastOrder,
        book: { author: book.author, imported_before: destination !== null, index, new_count: count, title: book.title } });
    });
    await new Promise(setImmediate);
  }
  if (books.length === 0) {
    releaseHighlightImportSource(held.id);
    return { status: 'nothing_new' };
  }
  return { books: books.sort((left, right) => right.lastOrder - left.lastOrder).map(({ book }) => book),
    first_import: !importedBefore, source_id: held.id, status: 'ready' };
}

function importBook(book: HeldHighlightBook, destination: string | null) {
  if (!isOriginal(destination)) return writeWithSyncVersions((driver, importedAt) => importIntoKindleTopic(driver, { book, importedAt }));
  const plan = planHighlightImport(openDatabaseConnection().driver, { book, targetNodeId: destination });
  const written = plan && writeBookHighlights({ book, expectedBodyHash: plan.bodyHash, includeUnplaced: true, kindleTopicId: null, targetNodeId: destination });
  if (written?.status !== 'imported') throw new Error('kindle_import_destination_changed');
  return written;
}

/** Each book is written completely or not at all, and one that fails does not keep the others from being imported. */
export async function runKindleBookImport(input: { bookIndexes: number[]; sourceId: string }): Promise<{
  changedNodeIds: string[]; result: NativeKindleBookImportResult | { status: 'source_released' };
}> {
  const books = input.bookIndexes.map((index) => heldHighlightBook(input.sourceId, index)).filter((book) => book !== null);
  const changedNodeIds: string[] = [];
  const result: NativeKindleBookImportResult = { added_count: 0, book_count: 0, failed_titles: [], status: 'finished', too_long_count: 0 };
  if (books.length !== input.bookIndexes.length) return { changedNodeIds, result: { status: 'source_released' } };
  const destinationOf = await runWithDatabaseConnectionOwner(() => createKindleBookDestinationLookup(openDatabaseConnection().driver));
  for (const book of books) {
    try {
      const written = await runWithDatabaseConnectionOwner(() => importBook(book, destinationOf(book)));
      changedNodeIds.push(...written.changedNodeIds);
      result.added_count += written.addedNodeIds.length;
      result.too_long_count += written.tooLongCount;
      result.book_count += 1;
    } catch (error) {
      logMainProcessOperationFailure('import_kindle_book', {}, error, 'Kindle book import failed');
      result.failed_titles.push(book.title);
    }
    await new Promise(setImmediate);
  }
  if (result.failed_titles.length === 0) releaseHighlightImportSource(input.sourceId);
  return { changedNodeIds, result };
}
