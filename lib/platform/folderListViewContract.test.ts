import { expect, it } from 'vitest';

import {
  EMPTY_FOLDER_LIST_VIEWS,
  listFolderListViews,
  parseFolderListViewPayload,
  resolveFolderListView,
  withFolderListView,
  withFolderListViewLook,
  withManagedFolderListView
} from './folderListViewContract.js';
import { BUILT_IN_FOLDER_LIST_VIEWS } from './folderListViewLook.js';

const { cards, list } = BUILT_IN_FOLDER_LIST_VIEWS;
const ids = (payload: Parameters<typeof listFolderListViews>[0]) => listFolderListViews(payload).map((view) => view.id);

it('keeps how a view looks when a folder changes its view, and the other way round', () => {
  const chosen = withFolderListView(EMPTY_FOLDER_LIST_VIEWS, 'books', 'cards');
  const edited = withFolderListViewLook(chosen, 'cards', { ...cards, cardsPerRow: 3 });
  expect(edited).toMatchObject({ viewByListId: { books: 'cards' }, views: { cards: { cardsPerRow: 3 } } });
  expect(withFolderListView(edited, 'books', 'list')).toMatchObject({ viewByListId: {}, views: { cards: { cardsPerRow: 3 } } });
});

it('drops the record when a view goes back to its default look', () => {
  const edited = withFolderListViewLook(EMPTY_FOLDER_LIST_VIEWS, 'cards', { ...cards, cardsPerRow: 5 });
  expect(withFolderListViewLook(edited, 'cards', cards)).toEqual(EMPTY_FOLDER_LIST_VIEWS);
});

it('reads a value stored before views had fields, and ignores a count that is not offered', () => {
  expect(parseFolderListViewPayload({ version: 1, viewByListId: { a: 'cards' } }).views).toEqual({});
  expect(parseFolderListViewPayload({ version: 1, viewByListId: {}, views: { cards: { cardsPerRow: 40 } } }).views).toEqual({});
  expect(parseFolderListViewPayload({ version: 1, viewByListId: {}, views: { cards: { cardsPerRow: 3 } } }).views.cards)
    .toEqual({ ...cards, cardsPerRow: 3 });
});

it('sends folders back to the default view when theirs is deleted, and never deletes the default', () => {
  const own = withFolderListView(
    withFolderListViewLook(EMPTY_FOLDER_LIST_VIEWS, 'mine', { ...list, name: 'Mine' }), 'books', 'mine'
  );
  const removed = withManagedFolderListView(own, 'remove', 'mine');
  expect(resolveFolderListView(own, 'books').look.name).toBe('Mine');
  expect(resolveFolderListView(removed, 'books').id).toBe('list');
  expect(ids(removed)).toEqual(['list', 'cards', 'table']);
  expect(withManagedFolderListView(own, 'remove', 'list')).toBe(own);
});

it('follows a new default view and keeps a deleted built-in view away after reading it back', () => {
  const changed = withManagedFolderListView(EMPTY_FOLDER_LIST_VIEWS, 'setDefault', 'table');
  const removed = withManagedFolderListView(changed, 'remove', 'list');
  const reread = parseFolderListViewPayload(JSON.parse(JSON.stringify(removed)));
  expect(ids(reread)).toEqual(['cards', 'table']);
  expect(resolveFolderListView(reread, 'any').id).toBe('table');
});
