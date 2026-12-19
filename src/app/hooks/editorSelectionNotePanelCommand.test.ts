import { expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import type { Node } from '../../features/nodes/model/nodeTypes';

import { createOpenSelectionNotePanel } from './editorSelectionNotePanelCommand';

function node(overrides: Partial<Node> & { id: string }): Node {
  return {
    anchorLink: null, content: '', createdAt: '', kind: 'topic', parentNodeId: null,
    reveal: '', review: null, title: overrides.id, updatedAt: '', ...overrides
  } as Node;
}

function open(nodesById: Record<string, Node>) {
  const editor = {
    getContent: () => 'Alpha\n\nBeta',
    getSelection: () => ({ from: 7, to: 11 }),
    getSelectionRanges: () => [{ from: 7, to: 11 }]
  } as unknown as EditorAdapter;
  const setContextMenu = vi.fn();
  createOpenSelectionNotePanel({
    activeNodeId: 'node-1',
    editorRef: { current: editor },
    nodesById,
    setContextMenu,
    trashedNodeIds: []
  })();
  return setContextMenu.mock.calls[0]?.[0];
}

it('opens the comment editor for a new passage', () => {
  expect(open({ 'node-1': node({ id: 'node-1' }) })).toMatchObject({
    initialNoteOpen: true,
    mode: 'annotation-toolbar'
  });
});

it('edits the existing highlight instead of stacking a second one', () => {
  const highlight = node({
    anchorLink: { id: 'a1', kind: 'highlight', locator: { from: 7, originalText: 'Beta', to: 11 } } as NonNullable<Node['anchorLink']>,
    content: 'Beta',
    id: 'highlight-1',
    parentNodeId: 'node-1'
  });

  expect(open({ 'node-1': node({ id: 'node-1' }), 'highlight-1': highlight })).toMatchObject({
    existingHighlight: { nodeId: 'highlight-1' },
    initialNoteOpen: true,
    mode: 'existing-highlight-toolbar',
    payload: null
  });
});
