import { beforeEach, expect, it, vi } from 'vitest';

import type { FormulaClozeCreatePayload } from '../features/formula-cloze/model/formulaCloze';
import type { Node } from '../features/nodes/model/nodeTypes';
import type { WorkspaceNodeMutationPatchResult } from '../shared/platform/workspaceRuntimeTypes';

import { readCachedWorkspaceNodeDocument, resetWorkspaceNodeDocumentCacheForTest } from './workspaceNodeDocumentCache';
import { useWorkspaceStore } from './workspaceStore';

const mutationRepository = vi.hoisted(() => ({
  syncNodeCreation: vi.fn<
    (
      node: Node,
      activeNodeId?: string | null
    ) => Promise<WorkspaceNodeMutationPatchResult | null>
  >(async () => null)
}));

vi.mock('./workspaceMutationRepository', () => ({
  getWorkspaceMutationRepository: () => mutationRepository
}));

beforeEach(() => {
  mutationRepository.syncNodeCreation.mockClear();
  useWorkspaceStore.persist.clearStorage();
  resetWorkspaceNodeDocumentCacheForTest();
  useWorkspaceStore.setState({
    activeNodeId: 'node-1',
    nodeOrder: ['node-1'],
    nodesById: {
      'node-1': {
        anchorLink: null,
        content: 'Before $E=mc^2$ after',
        createdAt: '2026-03-25T10:00:00.000Z',
        hasContent: true,
        hasReveal: false,
        id: 'node-1',
        kind: 'topic',
        parentNodeId: null,
        reveal: null,
        review: null,
        title: 'Parent',
        updatedAt: '2026-03-25T10:00:00.000Z'
      }
    },
    trashedNodeIds: [],
    untitledSequenceByParent: {}
  });
});

function createPayload(): FormulaClozeCreatePayload {
  return {
    display: 'inline',
    formulaRange: { from: 7, to: 15 },
    formulaSource: '$E=mc^2$',
    occurrenceKey: 'inline:7:15:E=mc^2',
    selection: {
      algorithm: 'katex-dom-leaf-v1',
      fallbackRect: { height: 0.4, width: 0.3, x: 0.1, y: 0.2 },
      leaves: [
        {
          path: [0],
          structureFingerprint: 'mord',
          textFingerprint: 'E=mc2'
        }
      ]
    }
  };
}

it('creates a formula cloze child without storing formula regions as image attachment state', async () => {
  const createdId = await useWorkspaceStore.getState().createFormulaClozeNode(
    'node-1',
    createPayload(),
    {
      promptContent: 'Before $E=mc^2$ after',
      revealContent: '$E=mc^2$'
    }
  );

  expect(createdId).toBeTruthy();
  const createdNode = useWorkspaceStore.getState().nodesById[createdId as string];
  expect(createdNode?.parentNodeId).toBe('node-1');
  expect(createdNode?.kind).toBe('item');
  expect(createdNode?.title).toBe('E=mc2');
  expect(createdNode?.content).toBe('Before $E=mc^2$ after');
  expect(createdNode?.reveal).toBe('$E=mc^2$');
  expect(createdNode?.review).not.toBeNull();
  expect(createdNode?.imageRegions).toBeUndefined();
  expect(useWorkspaceStore.getState().nodesById['node-1']?.imageRegions).toBeUndefined();
  expect(createdNode?.anchorLink).toMatchObject({
    kind: 'cloze',
    locator: {
      display: 'inline',
      fallbackRect: { height: 0.4, width: 0.3, x: 0.1, y: 0.2 },
      formulaSource: '$E=mc^2$',
      kind: 'formula-region',
      occurrenceKey: 'inline:7:15:E=mc^2'
    }
  });
  expect(readCachedWorkspaceNodeDocument(createdId as string)).toMatchObject({
    content: 'Before $E=mc^2$ after',
    reveal: '$E=mc^2$'
  });
  const createCall = mutationRepository.syncNodeCreation.mock.calls[0];
  expect(createCall?.[0]).toEqual(expect.objectContaining({ id: createdId }));
  expect(createCall).toHaveLength(2);
  expect(createCall?.[1]).toBe('node-1');
  expect(useWorkspaceStore.getState().activeNodeId).toBe('node-1');
});

it('rejects a formula cloze without a reusable DOM selection', async () => {
  const invalidPayload = {
    ...createPayload(),
    selection: {
      ...createPayload().selection,
      leaves: []
    }
  };
  const previousNodeOrder = useWorkspaceStore.getState().nodeOrder;

  const createdId = await useWorkspaceStore.getState().createFormulaClozeNode(
    'node-1',
    invalidPayload,
    { promptContent: '$E=mc^2$', revealContent: '$E=mc^2$' }
  );

  expect(createdId).toBeNull();
  expect(useWorkspaceStore.getState().nodeOrder).toEqual(previousNodeOrder);
});

it('refuses formula cloze creation inside an Item without writing', async () => {
  const node = useWorkspaceStore.getState().nodesById['node-1']!;
  useWorkspaceStore.setState({ nodesById: { 'node-1': { ...node, kind: 'item', reveal: 'Answer' } } });
  const before = useWorkspaceStore.getState().nodesById;
  expect(await useWorkspaceStore.getState().createFormulaClozeNode('node-1', createPayload(),
    { promptContent: '$E=mc^2$', revealContent: '$E=mc^2$' })).toBeNull();
  expect(useWorkspaceStore.getState().nodesById).toEqual(before);
  expect(mutationRepository.syncNodeCreation).not.toHaveBeenCalled();
});
