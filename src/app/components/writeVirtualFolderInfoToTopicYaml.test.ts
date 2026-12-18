import { beforeEach, expect, it, vi } from 'vitest';

import {
  createCollectionVirtualNodeFilter,
  createManualVirtualNodeFilter
} from '../../../lib/core/nodes/virtualNodeFilter';
import { ensureWorkspaceNodeDocumentReady } from '../../store/workspaceNodePreparation';
import { createInitialWorkspaceState, useWorkspaceStore } from '../../store/workspaceStore';
import { drainPendingNodeContentRuntimePersist } from '../../store/workspaceStoreContentRuntimePersist';

import { writeVirtualFolderInfoToTopicYaml } from './writeVirtualFolderInfoToTopicYaml';

vi.mock('../../store/workspaceNodePreparation', () => ({
  ensureWorkspaceNodeDocumentReady: vi.fn()
}));
vi.mock('../../store/workspaceStoreContentRuntimePersist', () => ({
  drainPendingNodeContentRuntimePersist: vi.fn(async () => true)
}));

beforeEach(() => {
  vi.clearAllMocks();
  const initial = createInitialWorkspaceState(new Date('2026-07-15T00:00:00.000Z'));
  useWorkspaceStore.setState({
    ...initial,
    nodeOrder: ['virtual-flow', 'topic-a', 'topic-b'],
    nodesById: {
      ...initial.nodesById,
      'virtual-flow': {
        content: '', createdAt: '2026-07-15T00:00:00.000Z', id: 'virtual-flow', isTitleManual: true,
        kind: 'folder', parentNodeId: 'special-virtual-root', reveal: null, review: null,
        specialKind: 'virtual', title: 'Flow', updatedAt: '2026-07-15T00:00:00.000Z',
        virtualFilter: createCollectionVirtualNodeFilter('Flow')
      },
      'topic-a': createTopic('topic-a'),
      'topic-b': createTopic('topic-b')
    },
    updateNodeContent: vi.fn(async () => true)
  });
});

it('force-loads matching Topics and idempotently merges the virtual folder collection', async () => {
  vi.mocked(ensureWorkspaceNodeDocumentReady).mockImplementation(async (nodeId) => ({
    content: nodeId === 'topic-a' ? 'Body A' : 'Body B',
    frontmatter: nodeId === 'topic-a' ? null : '---\ncollections:\n  - Flow\n---\n',
    hideTitleHeading: false,
    imageRegions: null,
    kind: 'topic',
    nodeId,
    reveal: null,
    virtualFilter: null
  }));

  await expect(writeVirtualFolderInfoToTopicYaml('virtual-flow')).resolves.toEqual({
    failed: 0,
    unchanged: 1,
    updated: 1
  });
  expect(ensureWorkspaceNodeDocumentReady).toHaveBeenCalledWith('topic-a', { forceLoad: true, keepWarm: true });
  expect(ensureWorkspaceNodeDocumentReady).toHaveBeenCalledWith('topic-b', { forceLoad: true, keepWarm: true });
  expect(useWorkspaceStore.getState().updateNodeContent).toHaveBeenCalledWith(
    'topic-a',
    'Body A',
    expect.objectContaining({ frontmatter: '---\ncollections:\n  - "Flow"\n---\n' })
  );
  expect(drainPendingNodeContentRuntimePersist).toHaveBeenCalledWith('topic-a');
});

it('writes manual virtual Folder membership to Topic YAML only when explicitly requested', async () => {
  const current = useWorkspaceStore.getState();
  useWorkspaceStore.setState({
    ...current,
    nodeOrder: ['virtual-manual', 'topic-a'],
    nodesById: {
      ...current.nodesById,
      'topic-a': { ...createTopic('topic-a'), collections: [] },
      'virtual-manual': {
        ...createTopic('virtual-manual'),
        kind: 'folder',
        manualChildOrder: ['topic-a'],
        parentNodeId: 'special-virtual-root',
        specialKind: 'virtual',
        title: 'Manual flow',
        virtualFilter: createManualVirtualNodeFilter()
      }
    },
    updateNodeContent: vi.fn(async () => true)
  });
  vi.mocked(ensureWorkspaceNodeDocumentReady).mockResolvedValue({
    content: 'Body A',
    hideTitleHeading: false,
    imageRegions: null,
    kind: 'topic',
    reveal: null,
    virtualFilter: null
  });

  await expect(writeVirtualFolderInfoToTopicYaml('virtual-manual')).resolves.toEqual({
    failed: 0,
    unchanged: 0,
    updated: 1
  });
  expect(useWorkspaceStore.getState().updateNodeContent).toHaveBeenCalledWith(
    'topic-a',
    'Body A',
    expect.objectContaining({ frontmatter: '---\ncollections:\n  - "Manual flow"\n---\n' })
  );
});

it('reports a failed force load without hiding successful items', async () => {
  vi.mocked(ensureWorkspaceNodeDocumentReady).mockImplementation(async (nodeId) => nodeId === 'topic-a' ? null : ({
    content: 'Body B', frontmatter: '---\ncollections:\n  - Flow\n---\n', hideTitleHeading: false,
    imageRegions: null, kind: 'topic', nodeId, reveal: null, virtualFilter: null
  }));

  await expect(writeVirtualFolderInfoToTopicYaml('virtual-flow')).resolves.toEqual({
    failed: 1,
    unchanged: 1,
    updated: 0
  });
});

it('reports a failed durable write instead of claiming an optimistic update', async () => {
  vi.mocked(ensureWorkspaceNodeDocumentReady).mockImplementation(async (nodeId) => ({
    content: `Body ${nodeId}`, hideTitleHeading: false,
    imageRegions: null, kind: 'topic', nodeId, reveal: null, virtualFilter: null
  }));
  vi.mocked(drainPendingNodeContentRuntimePersist).mockImplementation(async (nodeId) => nodeId !== 'topic-a');

  await expect(writeVirtualFolderInfoToTopicYaml('virtual-flow')).resolves.toEqual({
    failed: 1,
    unchanged: 0,
    updated: 1
  });
});

function createTopic(id: string) {
  return {
    collections: ['Flow'], content: '', createdAt: '2026-07-15T00:00:00.000Z', id,
    isTitleManual: true, kind: 'topic' as const, parentNodeId: null, reveal: null,
    review: null, title: id, updatedAt: '2026-07-15T00:00:00.000Z'
  };
}
