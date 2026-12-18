import { expect, it } from 'vitest';

import {
  EMPTY_FOLDER_LIST_VIEWS,
  parseFolderListViewPayload,
  withFolderListView,
  withFolderListViewLook
} from './folderListViewContract.js';

it('keeps how a view looks when a folder changes its view, and the other way round', () => {
  const chosen = withFolderListView(EMPTY_FOLDER_LIST_VIEWS, 'books', 'cards');
  const edited = withFolderListViewLook(chosen, 'cards', { cardsPerRow: 3 });
  expect(edited).toEqual({ version: 1, viewByListId: { books: 'cards' }, views: { cards: { cardsPerRow: 3 } } });
  expect(withFolderListView(edited, 'books', 'list')).toEqual({ version: 1, viewByListId: {}, views: { cards: { cardsPerRow: 3 } } });
});

it('drops the record when a view goes back to its default look', () => {
  const edited = withFolderListViewLook(EMPTY_FOLDER_LIST_VIEWS, 'cards', { cardsPerRow: 5 });
  expect(withFolderListViewLook(edited, 'cards', { cardsPerRow: 4 })).toEqual(EMPTY_FOLDER_LIST_VIEWS);
});

it('reads a stored value without looks and ignores a count that is not offered', () => {
  expect(parseFolderListViewPayload({ version: 1, viewByListId: { a: 'cards' } }).views).toEqual({});
  expect(parseFolderListViewPayload({ version: 1, viewByListId: {}, views: { cards: { cardsPerRow: 40 } } }).views).toEqual({});
});
