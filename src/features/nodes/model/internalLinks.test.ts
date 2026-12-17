import { expect, it } from 'vitest';

import { bodyPartNodeId } from '../../../../lib/core/database/bodyPartitionIdentity';

import { collectBacklinks, collectWikiLinkMatches, resolveInternalLink, resolveInternalLinkTargetId } from './internalLinks';
import type { Node } from './nodeTypes';

function createNode(overrides: Partial<Node>): Node {
  return {
    id: overrides.id ?? 'node-1',
    parentNodeId: overrides.parentNodeId ?? null,
    kind: overrides.kind ?? 'topic',
    title: overrides.title ?? 'Node',
    content: overrides.content ?? '',
    ...(overrides.hasContent !== undefined ? { hasContent: overrides.hasContent } : {}),
    anchorLink: overrides.anchorLink ?? null,
    reveal: overrides.reveal ?? null,
    review: overrides.review ?? null,
    createdAt: overrides.createdAt ?? '2026-04-12T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-04-12T00:00:00.000Z'
  };
}

it('collects visible wiki links and skips embeds', () => {
  expect(collectWikiLinkMatches('Read [[Alpha]] then ![[embedded-note]] and [[Beta]]')).toEqual([
    { from: 5, title: 'Alpha', to: 14 },
    { from: 43, title: 'Beta', to: 51 }
  ]);
});

it('resolves the first visible node whose title matches the wiki link', () => {
  const nodesById = {
    alpha: createNode({ id: 'alpha', title: 'Alpha' }),
    beta: createNode({ id: 'beta', title: 'Beta' })
  };

  expect(
    resolveInternalLinkTargetId({
      title: 'beta',
      nodeOrder: ['alpha', 'beta'],
      nodesById,
      trashedNodeIds: []
    })
  ).toBe('beta');
});

it('collects backlinks from visible nodes in workspace order', () => {
  const nodesById = {
    target: createNode({ id: 'target', title: 'Alpha' }),
    first: createNode({ id: 'first', title: 'First note', content: 'Start\nSee [[Alpha]] for details.\nEnd' }),
    second: createNode({ id: 'second', title: 'Second note', content: '[[Alpha]] appears twice.\nAnd [[Alpha]] again.' }),
    trashed: createNode({ id: 'trashed', title: 'Trashed note', content: '[[Alpha]] hidden.' })
  };

  expect(
    collectBacklinks({
      targetNodeId: 'target',
      nodeOrder: ['target', 'second', 'trashed', 'first'],
      nodesById,
      trashedNodeIds: ['trashed']
    })
  ).toEqual([
    {
      context: 'Alpha appears twice.',
      matchCount: 2,
      sourceNodeId: 'second',
      sourceTitle: 'Second note'
    },
    {
      context: 'See Alpha for details.',
      matchCount: 1,
      sourceNodeId: 'first',
      sourceTitle: 'First note'
    }
  ]);
});

it('opens an imported article by its node ID even when two articles have the same title', () => {
  const nodesById = {
    other: createNode({ id: 'other', title: 'Atomic Habits' }),
    article: createNode({ id: 'article', title: 'Renamed article' })
  };
  expect(resolveInternalLinkTargetId({
    title: 'node-id:article', nodesById, nodeOrder: ['other', 'article'], trashedNodeIds: []
  })).toBe('article');
});

const snapshotOf = (nodes: Node[], trashedNodeIds: string[] = []) => ({
  nodesById: Object.fromEntries(nodes.map(node => [node.id, node])), nodeOrder: nodes.map(node => node.id), trashedNodeIds
});

it('reports an ID link to a deleted or unknown topic as deleted, and an unknown title as missing', () => {
  const snapshot = snapshotOf([createNode({ id: 'gone', title: 'Gone' })], ['gone']);
  expect(resolveInternalLink({ ...snapshot, title: 'node-id:gone' })).toEqual({ status: 'deleted' });
  expect(resolveInternalLink({ ...snapshot, title: 'node-id:never-existed' })).toEqual({ status: 'deleted' });
  expect(resolveInternalLink({ ...snapshot, title: 'Gone' })).toEqual({ status: 'missing' });
});

it('opens the first live body part of an emptied chapter and the chapter itself otherwise', () => {
  const part = (index: number, extra: Partial<Node> = {}) => createNode({
    id: bodyPartNodeId('chapter', index), parentNodeId: 'chapter', title: `Part ${index}`, ...extra
  });
  const chapter = createNode({ id: 'chapter', title: 'Chapter', content: '', hasContent: false });
  const snapshot = snapshotOf([chapter, part(2), part(1)]);
  expect(resolveInternalLink({ ...snapshot, title: 'node-id:chapter' }))
    .toEqual({ status: 'found', nodeId: bodyPartNodeId('chapter', 1) });
  const firstTrashed = snapshotOf([chapter, part(1), part(2)], [bodyPartNodeId('chapter', 1)]);
  expect(resolveInternalLink({ ...firstTrashed, title: 'node-id:chapter' }))
    .toEqual({ status: 'found', nodeId: bodyPartNodeId('chapter', 2) });
  const withBody = snapshotOf([createNode({ id: 'chapter', title: 'Chapter', content: 'text', hasContent: true }), part(1)]);
  expect(resolveInternalLink({ ...withBody, title: 'node-id:chapter' })).toEqual({ status: 'found', nodeId: 'chapter' });
  expect(resolveInternalLink({ ...snapshot, title: 'Chapter' })).toEqual({ status: 'found', nodeId: 'chapter' });
});

it('counts links by node id and by aliased title as backlinks and shows only their display text', () => {
  const snapshot = snapshotOf([
    createNode({ id: 'chapter', title: 'Renamed chapter' }),
    createNode({ id: 'toc', title: 'Contents', content: '- [[node-id:chapter|1.1 Start]] and [[node-id:chapter|again]]' }),
    createNode({ id: 'by-title', title: 'Notes', content: 'See [[Renamed Chapter|that chapter]].' }),
    createNode({ id: 'other', title: 'Other', content: '[[node-id:elsewhere|Renamed chapter]]' })
  ]);
  expect(collectBacklinks({ ...snapshot, targetNodeId: 'chapter' })).toEqual([
    { sourceNodeId: 'toc', sourceTitle: 'Contents', context: '- 1.1 Start and again', matchCount: 2 },
    { sourceNodeId: 'by-title', sourceTitle: 'Notes', context: 'See that chapter.', matchCount: 1 }
  ]);
});
