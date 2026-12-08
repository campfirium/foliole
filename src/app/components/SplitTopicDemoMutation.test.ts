import { afterEach, expect, it } from 'vitest';

import { buildSplitTopicPreview } from '../../../lib/core/nodes/splitTopicModel';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { loadDemoSplitTopicPreview, saveDemoSplitTopicMutation } from './SplitTopicDemoMutation';

const at = '2026-12-01T00:00:00.000Z';
const node = (patch: Partial<Node> & Pick<Node, 'id' | 'kind'>): Node => ({
  parentNodeId: null, title: patch.id, content: '', reveal: null, createdAt: at, updatedAt: at, ...patch
});
const content = 'First part\n\n---\n\nSecond part';
const initial = useWorkspaceStore.getState();

afterEach(() => useWorkspaceStore.setState(initial, true));

it('splits a Demo topic in memory and moves a highlight onto the part that now holds its text', () => {
  const from = content.indexOf('Second');
  useWorkspaceStore.setState({
    trashedNodeIds: [],
    nodesById: {
      source: node({ id: 'source', kind: 'topic', content }),
      highlight: node({ id: 'highlight', kind: 'topic', parentNodeId: 'source',
        anchorLink: { id: 'a1', kind: 'highlight', locator: { from, to: from + 6, originalText: 'Second' } } })
    }
  });
  const preview = loadDemoSplitTopicPreview('source')!;
  expect(preview.content).toBe(content);
  const options = { delimiter: '---', footerText: '', headerText: '', keepDelimiter: false };
  const parts = buildSplitTopicPreview({ content, ...options });
  const generatedNodes = parts.map((part, index) => node({ id: `part-${index}`, kind: 'topic', title: part.title, content: part.body }));
  const result = saveDemoSplitTopicMutation({
    activeNodeId: 'part-0', expectedSourceRevision: preview.revision, generatedNodes,
    nodeOrder: ['part-0', 'part-1', 'highlight'], sourceNodeId: 'source', sourceParentNodeId: null,
    deletedAt: '2026-12-08T00:00:00.000Z', disposition: 'replace', splitOptions: options
  });
  if ('status' in result) throw new Error('unexpected source change');
  expect(result.deletedNodeIds).toEqual(['source']);
  expect(result.createdNodeIds).toEqual(['part-0', 'part-1']);
  const moved = result.nodes.find((snapshot) => snapshot.nodeId === 'highlight')!;
  expect(moved.parentNodeId).toBe('part-1');
  const locator = moved.anchorLink?.locator as { from: number; to: number };
  expect(parts[1]!.body.slice(locator.from, locator.to)).toBe('Second');
});

it('reports a changed source instead of splitting stale content', () => {
  useWorkspaceStore.setState({ trashedNodeIds: [], nodesById: { source: node({ id: 'source', kind: 'topic', content }) } });
  const result = saveDemoSplitTopicMutation({
    activeNodeId: 'part-0', expectedSourceRevision: 'stale', generatedNodes: [], nodeOrder: [],
    sourceNodeId: 'source', sourceParentNodeId: null, disposition: 'keep-as-parent'
  });
  expect(result).toMatchObject({ status: 'source-changed' });
});
