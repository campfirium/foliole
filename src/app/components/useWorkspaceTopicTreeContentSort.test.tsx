import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';

import { resetFolderListSortMemoryForTests } from '../../shared/platform/desktop/folderListSortMemoryStore';

import { useDocumentPanelFolderListSort } from './useDocumentPanelFolderListSort';
import { useWorkspaceTopicTreeContentSort } from './useWorkspaceTopicTreeContentSort';

beforeEach(() => resetFolderListSortMemoryForTests());

function renderBothLists(initialFolderId: string) {
  return renderHook(
    ({ folderId }) => ({
      main: useDocumentPanelFolderListSort(folderId, 'dateSaved'),
      side: useWorkspaceTopicTreeContentSort(folderId, false)
    }),
    { initialProps: { folderId: initialFolderId } }
  );
}

it('keeps a separate side list sort for each folder', () => {
  const view = renderBothLists('inbox');
  act(() => view.result.current.side.setSortKey('importedAt'));

  view.rerender({ folderId: 'archive' });
  expect(view.result.current.side.sort).toEqual({ direction: 'desc', key: 'modifiedAt' });
  act(() => view.result.current.side.setSortKey('name'));

  view.rerender({ folderId: 'inbox' });
  expect(view.result.current.side.sort).toEqual({ direction: 'desc', key: 'importedAt' });
});

it('shows the same sort in the side list and the main list, whichever one changed it', () => {
  const view = renderBothLists('inbox');
  act(() => view.result.current.side.setSortKey('importedAt'));
  expect(view.result.current.main).toMatchObject({ direction: 'desc', key: 'dateImported' });

  act(() => view.result.current.main.setKey('name'));
  expect(view.result.current.side.sort.key).toBe('name');
});

it('shares a dive sort with its main list', () => {
  const view = renderHook(() => ({
    main: useDocumentPanelFolderListSort('d1', 'dateSaved'),
    side: useWorkspaceTopicTreeContentSort('dive:d1', false)
  }));
  act(() => view.result.current.side.setSortKey('name'));
  expect(view.result.current.main.key).toBe('name');
});

it('returns to manual order by default and remembers another choice for that folder', () => {
  const view = renderHook(() => useWorkspaceTopicTreeContentSort('ordered', true));
  expect(view.result.current.sort).toEqual({ direction: 'asc', key: 'manual' });

  act(() => view.result.current.setSortKey('modifiedAt'));
  expect(view.result.current.sort).toEqual({ direction: 'desc', key: 'modifiedAt' });

  act(() => view.result.current.setSortKey('manual'));
  expect(view.result.current.sort).toEqual({ direction: 'asc', key: 'manual' });
});
