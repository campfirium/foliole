import { expect, it } from 'vitest';

import { buildSequentialReadingReadPatch, buildSequentialReadingSourcePatch } from './sequentialReading.js';
import type { SequentialReadingNode, SequentialReadingProfile } from './sequentialReadingTypes.js';

const now = '2026-12-26T00:00:00.000Z';
type State = SequentialReadingProfile['state'];
const reading = (state: State): SequentialReadingProfile => ({ state, intervalDurationMs: 0, intervalGrowthFactor: 1,
  lastHandledAt: now, nextAt: now, priority: 0, readingPosition: 0, repetitionCount: 0 });
const topic = (id: string, parentNodeId: string, state: State, extra: Partial<SequentialReadingNode> = {}): SequentialReadingNode =>
  ({ id, parentNodeId, kind: 'topic', title: id, content: 'text', hasContent: true, createdAt: now, updatedAt: now,
    reading: reading(state), ...extra });
const excerpt = { anchorLink: { kind: 'highlight' } } as const;

function book(states: { excerpt: State; nested: State; note: State }) {
  const nodes = [
    { ...topic('library', '', 'active'), parentNodeId: null, kind: 'folder' as const, reading: null },
    topic('book', 'library', 'active', { sequentialReadingEnabled: true }),
    topic('chapter-1', 'book', 'active'),
    topic('excerpt', 'chapter-1', states.excerpt, excerpt),
    topic('nested-excerpt', 'excerpt', states.nested, excerpt),
    topic('note-under-excerpt', 'excerpt', states.note),
    topic('chapter-2', 'book', 'locked'),
    topic('chapter-3', 'book', 'locked')
  ];
  return { defaultPriority: 0 as const, now, nodeOrder: nodes.map(node => node.id),
    nodesById: Object.fromEntries(nodes.map(node => [node.id, node])) as Record<string, SequentialReadingNode> };
}
const states = (patch: { changes: { nodeId: string; afterReading: SequentialReadingProfile | null }[] } | null) =>
  Object.fromEntries((patch?.changes ?? []).map(change => [change.nodeId, change.afterReading?.state]));
const active = { excerpt: 'active', nested: 'active', note: 'active' } as const;
const locked = { excerpt: 'locked', nested: 'locked', note: 'locked' } as const;
const releasedExcerpts = { excerpt: 'active', 'nested-excerpt': 'active', 'note-under-excerpt': 'active' };

it('leaves excerpts of a book available when its order is recalculated', () => {
  expect(states(buildSequentialReadingSourcePatch({ ...book(active), enabled: true, sourceNodeId: 'book' }))).toEqual({});
});

it('opens the next chapter, not an excerpt, when a chapter is read to the end', () => {
  expect(states(buildSequentialReadingReadPatch({ ...book(active), readNodeId: 'chapter-1' }))).toEqual({ 'chapter-2': 'active' });
});

it('does not open a chapter when an excerpt is handled', () => {
  expect(states(buildSequentialReadingReadPatch({ ...book(active), readNodeId: 'excerpt' }))).toEqual({});
});

it('releases excerpts an earlier version locked', () => {
  const nodes = book(locked);
  for (const enabled of [true, false]) {
    expect(states(buildSequentialReadingSourcePatch({ ...nodes, enabled, sourceNodeId: 'book' }))).toMatchObject(releasedExcerpts);
  }
  expect(states(buildSequentialReadingReadPatch({ ...nodes, readNodeId: 'chapter-1' })))
    .toEqual({ ...releasedExcerpts, 'chapter-2': 'active' });
});

it('still orders an excerpt that was placed directly in a folder', () => {
  const nodes = [
    { ...topic('folder', '', 'active'), parentNodeId: null, kind: 'folder' as const, reading: null,
      sequentialReadingEnabled: true, manualChildOrder: ['a', 'moved-excerpt'] },
    topic('a', 'folder', 'active'), topic('moved-excerpt', 'folder', 'active', excerpt)
  ];
  expect(states(buildSequentialReadingSourcePatch({ defaultPriority: 0, now, enabled: true, sourceNodeId: 'folder',
    nodeOrder: nodes.map(node => node.id), nodesById: Object.fromEntries(nodes.map(node => [node.id, node])) })))
    .toEqual({ 'moved-excerpt': 'locked' });
});
