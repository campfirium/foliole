import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import {
  closeFeedView,
  isFeedViewOpen,
  openFeedManagement,
  openFeedPost,
  openFeedView,
  previewFeedView,
  toggleFeedView
} from '../components/feed/feedViewStore';

import type { BuildControllerLayoutPropsArgs } from './appControllerLayoutProps';
import {
  createOpenExternalSelection,
  createOpenNotesView,
  createOpenReviewView,
  createToggleTrashView,
  createToggleVirtualView
} from './appControllerTrashViewHandlers';
import { buildControllerSearchState } from './appSearchState';
import { useFeedEnterCleanup } from './useFeedEnterCleanup';
import { useTrashView } from './useTrashView';
import { useVirtualNodeView } from './useVirtualNodeView';

afterEach(() => {
  closeFeedView();
});

function createHandlerArgs() {
  return {
    externalView: { closeExternalView: vi.fn(), openExternalSelection: vi.fn() },
    runtime: { flushPendingEditorDraft: vi.fn(), setIsViewingTrashNode: vi.fn() },
    trash: { closeTrashView: vi.fn(), openTrashView: vi.fn() },
    virtualView: { closeVirtualView: vi.fn(), openVirtualView: vi.fn(), restoreBrowseView: vi.fn() }
  } as unknown as BuildControllerLayoutPropsArgs;
}

it('closes Feed whenever switching to review, notes, trash, virtual, or external library views', () => {
  const args = createHandlerArgs();

  openFeedView();
  createOpenReviewView(args)();
  expect(isFeedViewOpen()).toBe(false);

  openFeedView();
  createOpenNotesView(args)();
  expect(isFeedViewOpen()).toBe(false);

  openFeedView();
  createToggleTrashView(args)();
  expect(isFeedViewOpen()).toBe(false);

  openFeedView();
  createToggleVirtualView(args)('special-virtual-published');
  expect(isFeedViewOpen()).toBe(false);

  openFeedView();
  createOpenExternalSelection(args)({ absolutePath: '/tmp/doc.md', folderId: 'folder-1', kind: 'document' });
  expect(isFeedViewOpen()).toBe(false);
});

it('closes Feed when opening Trash or Virtual view directly', () => {
  const trash = renderHook(() => useTrashView({ clearActiveNode: vi.fn(), trashedNodeIds: [] }));
  openFeedView();
  act(() => trash.result.current.openTrashView());
  expect(isFeedViewOpen()).toBe(false);

  const virtualView = renderHook(() => useVirtualNodeView({
    browseRootNodeId: 'root',
    browseRootSpecialKind: undefined,
    clearActiveNode: vi.fn(),
    setBrowseRootNode: vi.fn()
  }));
  openFeedView();
  act(() => virtualView.result.current.openVirtualView('special-virtual-removed'));
  expect(isFeedViewOpen()).toBe(false);
});

it('opens Feed search results in Feed mode instead of underneath in the external library', () => {
  const openExternalSelection = vi.fn();
  const setIsSearchPaletteOpen = vi.fn();
  const state = buildControllerSearchState({
    externalLibrary: { openExternalSelection },
    nav: { handleSelectNode: vi.fn() },
    runtime: { isSearchPaletteOpen: true, setIsSearchPaletteOpen },
    trash: { closeTrashView: vi.fn() },
    virtualView: { restoreBrowseView: vi.fn() },
    ws: {
      nodeOrder: [],
      nodeViewById: {},
      nodesById: {} as never,
      setNodeViewState: vi.fn(),
      trashedNodeIds: []
    }
  });

  state.onOpenResult({
    excerpt: 'Summary',
    externalMatch: null,
    feedMatch: { itemId: 'post-42', query: 'rust', siteName: null, sourceId: 'feed-1' },
    id: 'feed:post-42',
    kind: 'feed',
    nodeMatch: null,
    pdfMatch: null,
    title: 'Rust Post',
    updatedAt: '2026-12-10T00:00:00.000Z'
  });

  expect(isFeedViewOpen()).toBe(true);
  expect(openExternalSelection).not.toHaveBeenCalled();
  expect(setIsSearchPaletteOpen).toHaveBeenCalledWith(false);
});

it('exits Flow and Immersive Reading for every real Feed entry but not during Appearance surface preview', () => {
  const exitImmersiveMode = vi.fn();
  const exitReviewSession = vi.fn();
  const exitStudyMode = vi.fn();
  renderHook(() => useFeedEnterCleanup({
    exitImmersiveMode,
    exitReviewSession,
    exitStudyMode,
    isImmersiveMode: true,
    isStudyMode: true
  }));

  act(() => previewFeedView(true));
  expect(isFeedViewOpen()).toBe(true);
  expect(exitReviewSession).not.toHaveBeenCalled();
  expect(exitStudyMode).not.toHaveBeenCalled();
  expect(exitImmersiveMode).not.toHaveBeenCalled();
  act(() => previewFeedView(false));

  act(() => openFeedManagement());
  expect(exitReviewSession).toHaveBeenCalledTimes(1);
  expect(exitStudyMode).toHaveBeenCalledTimes(1);
  expect(exitImmersiveMode).toHaveBeenCalledTimes(1);
  act(() => closeFeedView());

  act(() => toggleFeedView());
  expect(exitReviewSession).toHaveBeenCalledTimes(2);
  expect(exitStudyMode).toHaveBeenCalledTimes(2);
  expect(exitImmersiveMode).toHaveBeenCalledTimes(2);
  act(() => closeFeedView());

  act(() => {
    openFeedPost({ itemId: 'post-9', sourceId: 'feed-2' });
  });
  expect(exitReviewSession).toHaveBeenCalledTimes(3);
  expect(exitStudyMode).toHaveBeenCalledTimes(3);
  expect(exitImmersiveMode).toHaveBeenCalledTimes(3);
});
