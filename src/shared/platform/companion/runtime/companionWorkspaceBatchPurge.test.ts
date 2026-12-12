import { expect, it } from 'vitest';

import type { WorkspaceNodeSnapshot } from '../../../../../lib/core/database/workspaceSnapshotHelpers';

import { prepareCompanionBatchPurge } from './companionWorkspaceBatchPurge';

function node(id: string, parentNodeId: string | null, deletedAt: string | null) {
  return { id, parentNodeId, deletedAt, currentVersionId: `${id}-v` } as WorkspaceNodeSnapshot;
}

it('takes unmarked content below a trashed node into the purge, but never an unmarked root', () => {
  const nodes = { parent: node('parent', null, '2026-12-12T00:00:00.000Z'), excerpt: node('excerpt', 'parent', null) };

  expect(prepareCompanionBatchPurge(nodes, [{ id: 'parent', version: 'parent-v' }])?.entries.map(({ id }) => id))
    .toEqual(['parent', 'excerpt']);
  expect(prepareCompanionBatchPurge(nodes, [{ id: 'excerpt', version: 'excerpt-v' }])).toBeNull();
});
