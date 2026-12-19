import { expect, it } from 'vitest';

import {
  EMPTY_FOLDER_LIST_VIEWS,
  FOLDER_LIST_VIEW_PAYLOAD_VERSION,
  listFolderListViews,
  parseFolderListViewPayload,
  resolveFolderListView,
  withFolderListView,
  withFolderListViewLook,
  withManagedFolderListView
} from './folderListViewContract.js';
import { BUILT_IN_FOLDER_LIST_VIEWS, DEFAULT_FOLDER_LIST_VIEW_ID } from './folderListViewLook.js';

const base = BUILT_IN_FOLDER_LIST_VIEWS.default;
const ids = (payload: Parameters<typeof listFolderListViews>[0]) => listFolderListViews(payload).map((view) => view.id);

it('exposes the three built-in sample views by default and keeps folder choices independent', () => {
  expect(ids(EMPTY_FOLDER_LIST_VIEWS)).toEqual([DEFAULT_FOLDER_LIST_VIEW_ID, 'table', 'cards']);
  const withCards = withFolderListViewLook(EMPTY_FOLDER_LIST_VIEWS, 'shelf', { ...base, cardsPerRow: 3, layout: 'cards', name: 'Shelf' });
  const chosen = withFolderListView(withCards, 'books', 'shelf');
  expect(chosen).toMatchObject({ viewByListId: { books: 'shelf' }, views: { shelf: { cardsPerRow: 3, layout: 'cards', name: 'Shelf' } } });
  expect(withFolderListView(chosen, 'books', DEFAULT_FOLDER_LIST_VIEW_ID).viewByListId).toEqual({});
});

it('drops the record when the built-in default view returns to its stock look', () => {
  const edited = withFolderListViewLook(EMPTY_FOLDER_LIST_VIEWS, DEFAULT_FOLDER_LIST_VIEW_ID, { ...base, cardsPerRow: 5 });
  expect(withFolderListViewLook(edited, DEFAULT_FOLDER_LIST_VIEW_ID, base)).toEqual(EMPTY_FOLDER_LIST_VIEWS);
});

it('parses density, column widths, image slot settings, and atomic field attributes while ignoring invalid values', () => {
  const parsed = parseFolderListViewPayload({
    version: FOLDER_LIST_VIEW_PAYLOAD_VERSION,
    viewByListId: { books: 'shelf' },
    views: {
      shelf: {
        cardsPerRow: 40,
        columnWidths: { title: 420, author: 10 },
        density: 'compact',
        imageFit: 'cover',
        imageRatio: [4, 3],
        imageReserveSpace: false,
        layout: 'cards',
        lines: [[{ field: 'image' }], [{ align: 'right', field: 'title', maxLines: 2, reserveSpace: true, style: 'primary' }]],
        name: 'Shelf'
      }
    }
  });
  expect(parsed.views.shelf).toMatchObject({
    cardsPerRow: 4,
    columnWidths: { author: 60, title: 420 },
    density: 'compact',
    imageFit: 'cover',
    imageRatio: [4, 3],
    imageReserveSpace: false,
    imageShown: true,
    layout: 'cards',
    lines: [[{ field: 'image' }], [{ align: 'right', field: 'title', maxLines: 2, reserveSpace: true, style: 'primary' }]],
    name: 'Shelf'
  });
});

it('sends folders back to the default view when theirs is deleted, and never deletes the active default', () => {
  const own = withFolderListView(
    withFolderListViewLook(EMPTY_FOLDER_LIST_VIEWS, 'mine', { ...base, name: 'Mine' }), 'books', 'mine'
  );
  const removed = withManagedFolderListView(own, 'remove', 'mine');
  expect(resolveFolderListView(own, 'books').look.name).toBe('Mine');
  expect(resolveFolderListView(removed, 'books').id).toBe(DEFAULT_FOLDER_LIST_VIEW_ID);
  expect(ids(removed)).toEqual([DEFAULT_FOLDER_LIST_VIEW_ID, 'table', 'cards']);
  expect(withManagedFolderListView(own, 'remove', DEFAULT_FOLDER_LIST_VIEW_ID)).toBe(own);
});

it('follows a custom default view and keeps a deleted built-in view away after reading it back', () => {
  const withCustom = withFolderListViewLook(EMPTY_FOLDER_LIST_VIEWS, 'mine', { ...base, layout: 'table', name: 'Mine' });
  const changed = withManagedFolderListView(withCustom, 'setDefault', 'mine');
  const removed = withManagedFolderListView(changed, 'remove', DEFAULT_FOLDER_LIST_VIEW_ID);
  const reread = parseFolderListViewPayload(JSON.parse(JSON.stringify(removed)));
  expect(ids(reread)).toEqual(['table', 'cards', 'mine']);
  expect(resolveFolderListView(reread, 'any').id).toBe('mine');
  // Pre-release v1 payloads cleanly reset to the fresh three starter sample views.
  expect(parseFolderListViewPayload({ version: 1, viewByListId: {}, views: { default: { layout: 'cards' } } })).toEqual(EMPTY_FOLDER_LIST_VIEWS);
});
