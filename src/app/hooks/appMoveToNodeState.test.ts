import { beforeEach, expect, it, vi } from 'vitest';

import { readRecentMoveFolders, recordRecentMoveFolder } from '../components/moveFolderRecents';

import { buildControllerMoveToNodeState } from './appMoveToNodeState';

beforeEach(() => localStorage.clear());

it('keeps move-to palette data empty while closed', () => {
  const state = buildControllerMoveToNodeState({
    runtime: {
      isMoveToNodePaletteOpen: false,
      recentNodeIds: [],
      recordRecentNode: () => undefined,
      setIsMoveToNodePaletteOpen: () => undefined
    } as never,
    ws: {
      activeNodeId: 'node-1',
      moveNode: async () => true,
      nodeOrder: ['node-1', 'node-2'],
      nodesById: {
        'node-1': {
          id: 'node-1',
          kind: 'topic',
          parentNodeId: null,
          title: 'Atlas',
          content: 'Body',
          reveal: null,
          review: null,
          createdAt: '',
          updatedAt: ''
        },
        'node-2': {
          id: 'node-2',
          kind: 'folder',
          parentNodeId: null,
          title: 'Shelf',
          content: '',
          reveal: null,
          review: null,
          createdAt: '',
          updatedAt: ''
        }
      },
      trashedNodeIds: []
    } as never
  });

  expect(state.isOpen).toBe(false);
  expect(state.nodeOrder).toEqual([]);
  expect(state.nodesById).toEqual({});
});

it('moves a frozen current-view source snapshot through the move-to palette', async () => {
  const closeMoveToNodePalette = vi.fn();
  const moveNodes = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const state = buildControllerMoveToNodeState({
    runtime: {
      closeMoveToNodePalette,
      isMoveToNodePaletteOpen: true,
      moveToNodeSourceSnapshot: [
        { anchorLink: null, id: 'topic-a', kind: 'topic', parentNodeId: 'folder-a' },
        { anchorLink: null, id: 'topic-b', kind: 'topic', parentNodeId: 'folder-a' },
        {
          anchorLink: { id: 'anchor-a', kind: 'highlight' },
          id: 'derived-a',
          kind: 'topic',
          parentNodeId: 'folder-a'
        }
      ],
      recentNodeIds: [],
      setIsMoveToNodePaletteOpen: () => undefined
    } as never,
    ws: {
      activeNodeId: null,
      moveNodes,
      nodeOrder: ['folder-a', 'topic-a', 'topic-child', 'topic-b', 'derived-a', 'folder-b'],
      nodesById: {
        'folder-a': createTestNode('folder-a', 'folder', null),
        'folder-b': createTestNode('folder-b', 'folder', null),
        'topic-a': createTestNode('topic-a', 'topic', 'folder-a'),
        'topic-b': createTestNode('topic-b', 'topic', 'folder-a'),
        'topic-child': createTestNode('topic-child', 'topic', 'topic-a'),
        'derived-a': {
          ...createTestNode('derived-a', 'topic', 'folder-a'),
          anchorLink: { id: 'anchor-a', kind: 'highlight' }
        }
      },
      trashedNodeIds: []
    } as never
  });

  expect(state.nodeOrder).toEqual(['folder-b']);

  await state.onOpenNode('folder-b');
  expect(readRecentMoveFolders()).toEqual([]);
  expect(closeMoveToNodePalette).not.toHaveBeenCalled();
  await state.onOpenNode('folder-b');

  expect(readRecentMoveFolders()).toEqual(['folder-b']);
  expect(moveNodes).toHaveBeenCalledWith(['topic-a', 'topic-b'], 'folder-b', 'child', 'stay');
  expect(closeMoveToNodePalette).toHaveBeenCalledTimes(1);
});

it('stores only the last five distinct folders in most recent order', () => {
  ['a', 'b', 'c', 'd', 'e', 'f', 'c'].forEach(recordRecentMoveFolder);
  expect(readRecentMoveFolders()).toEqual(['c', 'f', 'e', 'd', 'b']);
});

it('does not expose move targets for a generated EPUB chapter', () => {
  const state = buildControllerMoveToNodeState({
    runtime: {
      isMoveToNodePaletteOpen: true,
      moveToNodeSourceSnapshot: null,
      recentNodeIds: [],
      recordRecentNode: vi.fn(),
      closeMoveToNodePalette: vi.fn()
    } as never,
    ws: {
      activeNodeId: 'node-epub-0123456789abcdef01234567',
      moveNodes: vi.fn(),
      nodeOrder: ['folder-a', 'node-epub-0123456789abcdef01234567'],
      nodesById: {
        'folder-a': createTestNode('folder-a', 'folder', null),
        'node-epub-0123456789abcdef01234567': createTestNode(
          'node-epub-0123456789abcdef01234567',
          'topic',
          'epub-book-root'
        )
      },
      trashedNodeIds: []
    } as never
  });

  expect(state.nodeOrder).toEqual([]);
});

function createTestNode(id: string, kind: 'folder' | 'topic' | 'item', parentNodeId: string | null) {
  return {
    anchorLink: null,
    content: '',
    createdAt: '',
    id,
    kind,
    parentNodeId,
    reveal: null,
    review: null,
    title: id,
    updatedAt: ''
  };
}
