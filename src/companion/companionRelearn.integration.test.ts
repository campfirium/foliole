// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { recomputeNodeReviewWithDb } from '../../lib/core/database/reviewProjection';
import { replayCompanionFlowHistory } from '../shared/platform/companion/runtime/companionFlowHistory';
import { companionFlowHistoryKey } from '../shared/platform/companion/runtime/companionFlowHistoryStore';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { relearnCompanionBatch } from '../shared/platform/companion/runtime/companionWorkspaceBatchLearning';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { iosCompanionHostName } from '../shared/platform/companion/runtime/iosCompanionMutationState';
import { loadIosCompanionWorkspaceSnapshot } from '../shared/platform/companion/sync/workspace-state/iosCompanionWorkspaceSnapshotStore';
import { saveCompanionSyncNodeReadingRecord } from '../shared/platform/companionSyncStateWriters';
import { createEmptyReviewSession } from '../store/workspaceReviewReading';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

const AT = '2026-11-21T00:00:00.000Z';
const dismissed = { intervalDurationMs: 1, intervalGrowthFactor: 2, lastHandledAt: AT, nextAt: AT, priority: 5,
  readingPosition: 0, repetitionCount: 3, state: 'dismissed' as const };

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
beforeEach(async () => {
  library = await createSearchLibrary(4, 2);
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'box', kind: 'folder', parentNodeId: null, title: 'box' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'article', kind: 'topic', parentNodeId: 'box', title: 'article' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'question', kind: 'item', parentNodeId: 'article', title: 'question' });
});
afterEach(async () => { await library.close(); });

async function node(id: string) {
  return (await getIosCompanionDatabaseOwner().readSnapshot(db => loadIosCompanionWorkspaceSnapshot(db)))!.nodesById[id]!;
}

async function relearn(id: string) {
  await relearnCompanionBatch([{ id, version: (await node(id)).currentVersionId! }]);
}

async function replay(mode: 'undo' | 'redo') {
  const host = await getIosCompanionDatabaseOwner().readSnapshot(db => iosCompanionHostName(db));
  await replayCompanionFlowHistory(companionFlowHistoryKey(host), mode, createEmptyReviewSession());
}

const events = () => library.database.prepare("SELECT kind FROM review_log WHERE node_id = 'question' ORDER BY rowid")
  .all().map(row => (row as { kind: string }).kind);

it('relearns a dismissed topic without touching its item, and undoes and redoes it', async () => {
  await saveCompanionSyncNodeReadingRecord({ nodeId: 'article', reading: dismissed });
  const question = await node('question');

  await relearn('article');
  expect((await node('article')).reading ?? null).toBeNull();
  expect(await node('question')).toEqual(question);
  await replay('undo');
  expect((await node('article')).reading).toMatchObject({ state: 'dismissed', repetitionCount: 3 });
  await replay('redo');
  expect((await node('article')).reading ?? null).toBeNull();
});

it('relearns a graded and dismissed item, and undo brings back its review progress', async () => {
  library.database.prepare(`INSERT INTO review_log (id, op_id, host_name, node_id, grade, scheduler_version, reviewed_at, kind)
    VALUES ('graded', 'graded', 'desk', 'question', 3, '', ?, 'review')`).run(AT);
  await getIosCompanionDatabaseOwner().runWriter(db => recomputeNodeReviewWithDb(db, 'question'), { kind: 'business' });
  const graded = (await node('question')).review;
  expect(graded).toMatchObject({ reps: 1 });
  await saveCompanionSyncNodeReadingRecord({ nodeId: 'question', reading: dismissed });

  await relearn('question');
  expect((await node('question')).review ?? null).toBeNull();
  expect((await node('question')).reading ?? null).toBeNull();
  await replay('undo');
  expect((await node('question')).review).toEqual(graded);
  expect((await node('question')).reading).toMatchObject({ state: 'dismissed' });
  await replay('redo');
  expect((await node('question')).review ?? null).toBeNull();
  await replay('undo');
  expect((await node('question')).review).toEqual(graded);
  // Review facts are only ever added.
  expect(events().filter(kind => kind === 'review')).toHaveLength(1);
  expect(events().filter(kind => kind === 'reset').length).toBe(events().filter(kind => kind === 'void').length);
});
