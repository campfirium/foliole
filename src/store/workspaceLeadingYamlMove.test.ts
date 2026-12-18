import { beforeEach, describe, expect, it } from 'vitest';

import { leaveNodeDocument, noteNodeDocumentEdit, openNodeDocument } from './workspaceLeadingYamlMove';
import { useWorkspaceStore } from './workspaceStore';

const TYPED = '---\ntitle: Typed\n---\nBody';

function seed(nodeId: string, content: string, frontmatter: string | null = null) {
  useWorkspaceStore.setState((state) => ({
    nodesById: { ...state.nodesById, [nodeId]: {
      id: nodeId, title: 'Note', kind: 'topic', content, frontmatter, parentId: null,
      hasContent: true, bodyStatus: 'ready', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
    } as never }
  }));
}

const node = (nodeId: string) => useWorkspaceStore.getState().nodesById[nodeId]!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function visit(nodeId: string, edited: boolean) {
  openNodeDocument(nodeId);
  if (edited) noteNodeDocumentEdit(nodeId, '');
  leaveNodeDocument(nodeId);
  await settle();
}

describe('leading YAML on leaving a document', () => {
  beforeEach(() => useWorkspaceStore.setState({ trashedNodeIds: [] }));

  it('moves typed YAML into the properties and undoes as one change', async () => {
    seed('a', TYPED);
    await visit('a', true);
    expect(node('a')).toMatchObject({ content: 'Body', frontmatter: '---\ntitle: Typed\n---\n' });

    await useWorkspaceStore.getState().undoWorkspaceAction();
    await settle();
    expect(node('a')).toMatchObject({ content: TYPED, frontmatter: null });

    await visit('a', true);
    expect(node('a').content).toBe(TYPED);
  });

  it('leaves an untouched document alone', async () => {
    seed('b', TYPED);
    await visit('b', false);
    expect(node('b').content).toBe(TYPED);
  });

  it('does not move while the same document is remounted', async () => {
    seed('c', TYPED);
    openNodeDocument('c');
    noteNodeDocumentEdit('c', '');
    leaveNodeDocument('c');
    openNodeDocument('c');
    await settle();
    expect(node('c').content).toBe(TYPED);
  });
});
