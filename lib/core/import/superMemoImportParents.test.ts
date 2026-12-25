import { expect, it } from 'vitest';

import type { NativeSuperMemoPreviewRow } from '../../platform/nativeSuperMemoImportContract.js';

import { planSuperMemoImportParents, superMemoArticleMoves } from './superMemoImportParents.js';

type Row = NativeSuperMemoPreviewRow;

function row(id: number, outcome: Row['outcome'], parentId: number | null, structureParentId: number | null,
  sourceArticleId?: number): Row {
  return {
    id, outcome, parentId, sourceType: outcome === 'item' ? 'Item' : 'Topic', title: `#${id}`, issue: null,
    intervalDays: null, lastRepetition: null, historyCount: 0, replayedCount: 0, historyNeedsReview: false,
    sourceDue: null, recalculatedDue: null, ...(sourceArticleId === undefined ? {} : { sourceArticleId }),
    structure: { parentId: structureParentId, editable: false, folderBody: false, sourceHasBody: true }
  };
}

it('keeps the confirmed structure but moves material filed away from its source article under it', () => {
  const parents = planSuperMemoImportParents([
    row(1, 'folder', null, null),
    row(2, 'topic', 1, 1),
    row(3, 'topic', 1, 1),
    row(4, 'item', 2, 2, 3),
    row(5, 'topic', 3, 3),
    row(6, 'item', 5, 5, 3)
  ]);
  expect(parents.get(4)).toBe(3);
  expect(parents.get(6)).toBe(5);
  expect(parents.get(5)).toBe(3);
});

it('leaves the dropped collection root, skipped articles and would-be cycles in the confirmed structure', () => {
  const parents = planSuperMemoImportParents([
    row(1, 'topic', null, null),
    row(2, 'topic', 1, null, 1),
    row(3, 'skipped', 1, null),
    row(4, 'item', 2, 2, 3),
    row(7, 'topic', 1, null, 8),
    row(8, 'topic', 7, 7, 7)
  ]);
  expect(parents.get(2)).toBeNull();
  expect(parents.get(4)).toBe(2);
  expect(parents.get(7)).toBeNull();
  expect(parents.get(8)).toBe(7);
});

it('reports only the materials that leave their confirmed position for a source article', () => {
  expect([...superMemoArticleMoves([
    row(1, 'folder', null, null),
    row(2, 'topic', 1, 1),
    row(3, 'topic', 1, 1),
    row(4, 'item', 2, 2, 3),
    row(5, 'item', 3, 3, 3)
  ])]).toEqual([[4, 3]]);
});
