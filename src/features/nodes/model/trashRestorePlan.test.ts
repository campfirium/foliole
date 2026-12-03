import { expect, it } from 'vitest';

import type { NodeKind } from '../../../../lib/core/nodes/nodeKind';

import {
  applyTrashRestorePlacement,
  collectTrashRestoreIds,
  findTrashRestorePath,
  needsTrashRestoreChoice,
  withoutSkippedBranches
} from './trashRestorePlan';

type Entry = { id: string; kind: NodeKind; parentNodeId: string | null; deletedAt: string | null; anchorLink: unknown };
const node = (id: string, parentNodeId: string | null, deletedAt: string | null, kind: NodeKind = 'topic', anchorLink: unknown = null) =>
  ({ id, parentNodeId, deletedAt, kind, anchorLink });
const library = (...entries: Entry[]): Record<string, Entry> => Object.fromEntries(entries.map(entry => [entry.id, entry]));

const nodes = library(
  node('special-inbox', null, null, 'folder'),
  node('shelf', null, 'late', 'folder'),
  node('box', 'shelf', 'late', 'folder'),
  node('topic', 'box', 'late'),
  node('question', 'topic', 'late', 'item'),
  node('cloze', 'topic', 'late', 'item', { anchor: 1 }),
  node('early', 'topic', 'early'),
  node('early-child', 'early', 'early', 'item'),
  node('sibling', 'box', 'late')
);

it('restores the selection with what was deleted together, leaving siblings and separate deletions', () => {
  expect(collectTrashRestoreIds(nodes, ['topic'])).toEqual(['topic', 'question', 'cloze']);
  expect(collectTrashRestoreIds(nodes, ['early'])).toEqual(['early', 'early-child']);
  expect(collectTrashRestoreIds(nodes, ['shelf'])).toEqual(['shelf', 'box', 'topic', 'question', 'cloze', 'sibling']);
  expect(collectTrashRestoreIds(nodes, ['early', 'topic'])).toEqual(['topic', 'question', 'cloze', 'early', 'early-child']);
});

it('does not reach content with the same time below a separate deletion', () => {
  const nested = library(node('a', null, 'late', 'folder'), node('b', 'a', 'early', 'folder'), node('c', 'b', 'late'));
  expect(collectTrashRestoreIds(nested, ['a'])).toEqual(['a']);
  expect(collectTrashRestoreIds(nested, ['a', 'c'])).toEqual(['a', 'c']);
  expect(findTrashRestorePath(nested, ['a', 'c'])).toEqual({ ancestorIds: ['b'], branchIds: ['c'] });
});

it('restores only the trashed path above the selection', () => {
  const written = applyTrashRestorePlacement(nodes, collectTrashRestoreIds(nodes, ['topic']), 'path');
  expect(written.map(entry => [entry.id, entry.parentNodeId, entry.deletedAt])).toEqual([
    ['shelf', null, null], ['box', 'shelf', null], ['topic', 'box', null], ['question', 'topic', null], ['cloze', 'topic', null]]);
});

it('moves only the top of the branch to Inbox', () => {
  const written = applyTrashRestorePlacement(nodes, collectTrashRestoreIds(nodes, ['topic']), 'inbox');
  expect(written.map(entry => [entry.id, entry.parentNodeId])).toEqual([
    ['topic', 'special-inbox'], ['question', 'topic'], ['cloze', 'topic']]);
});

it('asks only when something above is in Trash and the selection can live in Inbox', () => {
  expect(needsTrashRestoreChoice(nodes, ['topic'])).toBe(true);
  expect(needsTrashRestoreChoice(nodes, ['shelf'])).toBe(false);
  expect(needsTrashRestoreChoice(nodes, ['shelf', 'topic'])).toBe(false);
  expect(needsTrashRestoreChoice(nodes, ['cloze'])).toBe(false);
  expect(() => applyTrashRestorePlacement(nodes, ['cloze'], 'inbox')).toThrow('trash_restore_inbox_unavailable');
});

it('finds a trashed folder above a live one', () => {
  const stranded = library(node('a', null, 'late', 'folder'), node('b', 'a', null, 'folder'), node('c', 'b', 'late'));
  expect(findTrashRestorePath(stranded, ['c'])).toEqual({ ancestorIds: ['a'], branchIds: ['c'] });
});

it('keeps what is below a skipped duplicate in Trash with it', () => {
  expect(withoutSkippedBranches(nodes, ['box', 'topic', 'question', 'sibling'], ['topic'])).toEqual(['box', 'sibling']);
});
