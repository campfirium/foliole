// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { collectTopicDismissIds } from '../features/nodes/model/nodeDismissTargets';
import { refreshCompanionWorkspaceAfterMutation } from '../shared/platform/companion/companionWorkspaceRepository';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { dismissCompanionTopicBranch } from '../shared/platform/companion/runtime/companionTopicBranchDismiss';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { readCompanionContentSource, saveCompanionContentEdit } from '../shared/platform/companion/editing/companionContentEditing';
import { loadIosCompanionWorkspaceSnapshot } from '../shared/platform/companion/sync/workspace-state/iosCompanionWorkspaceSnapshotStore';
import { saveCompanionSyncNodeReadingRecord } from '../shared/platform/companionSyncStateWriters';
import { collectWorkspaceDismissChanges } from '../store/workspaceDismissChanges';
import type { WorkspaceState } from '../store/workspaceStore';

const reads = vi.hoisted(() => ({ fullSnapshots: 0 }));

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});
vi.mock('../shared/platform/companion/sync/workspace-state/iosCompanionWorkspaceSnapshotStore', async importOriginal => {
  const original = await importOriginal<typeof import('../shared/platform/companion/sync/workspace-state/iosCompanionWorkspaceSnapshotStore')>();
  return { ...original, loadIosCompanionWorkspaceSnapshot: (...args: Parameters<typeof original.loadIosCompanionWorkspaceSnapshot>) => {
    reads.fullSnapshots += 1;
    return original.loadIosCompanionWorkspaceSnapshot(...args);
  } };
});

// A Sequential Reading book on a shelf: chapters with pages, one of them already read, the rest waiting.
const TREE = [['shelf', null, 'folder'], ['book', 'shelf', 'topic'], ['after', 'shelf', 'topic'],
  ['ch1', 'book', 'topic'], ['ch2', 'book', 'topic'], ['p1', 'ch1', 'topic'], ['p2', 'ch1', 'topic'], ['q1', 'ch2', 'topic']] as const;
const AT = '2026-11-21T00:00:00.000Z';
const reading = (state: 'active' | 'locked' | 'done') => ({ intervalDurationMs: 1, intervalGrowthFactor: 2,
  lastHandledAt: AT, nextAt: AT, priority: 5, readingPosition: 0, repetitionCount: 0, state });

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
beforeEach(async () => {
  library = await createSearchLibrary(20, 16);
  for (const [id, parentNodeId, kind] of TREE) {
    await mutateCompanionWorkspace({ type: 'create', nodeId: id, kind, parentNodeId, title: id });
    if (kind !== 'topic') continue;
    const source = await readCompanionContentSource(id);
    await saveCompanionContentEdit({ nodeId: id, baseVersionId: source.versionId, versionId: `text-${id}`, content: 'text', updatedAt: AT });
  }
  await saveCompanionSyncNodeReadingRecord({ nodeId: 'p1', reading: reading('done') });
  await saveCompanionSyncNodeReadingRecord({ nodeId: 'p2', reading: reading('active') });
  for (const id of ['ch2', 'q1']) await saveCompanionSyncNodeReadingRecord({ nodeId: id, reading: reading('locked') });
});
afterEach(async () => { await library.close(); });

async function completeSnapshot() {
  return (await getIosCompanionDatabaseOwner().readSnapshot(db => loadIosCompanionWorkspaceSnapshot(db)))!;
}

it.each([
  ['the whole book', ['book'], 'book'],
  ['a chapter inside the book', ['book'], 'ch1'],
  ['the whole book inside a Sequential Reading folder', ['shelf', 'book'], 'book']
])('dismisses %s without reading the library, as a whole-library plan would', async (_name, sources, target) => {
  for (const id of sources) library.database.prepare('UPDATE nodes SET sequential_reading_enabled = 1 WHERE id = ?').run(id);
  await refreshCompanionWorkspaceAfterMutation(null);
  const before = await completeSnapshot();
  const nodesById = before.nodesById as unknown as WorkspaceState['nodesById'];
  const expected = collectWorkspaceDismissChanges({ nodeIds: collectTopicDismissIds(target, nodesById), now: AT,
    state: { nodesById, nodeOrder: before.nodeOrder, trashedNodeIds: before.trashedNodeIds } }).changes;
  expect(expected.length).toBeGreaterThan(0);
  reads.fullSnapshots = 0;
  const dismissed = await dismissCompanionTopicBranch({ id: target, version: before.nodesById[target]!.currentVersionId! });
  const refreshed = await refreshCompanionWorkspaceAfterMutation();
  expect(reads.fullSnapshots).toBe(0);
  expect([...dismissed].sort()).toEqual(expected.map(change => change.nodeId).sort());
  for (const change of expected) expect(refreshed!.nodesById[change.nodeId]!.reading?.state).toBe(change.afterReading?.state);
  expect(refreshed!.nodesById).toEqual((await completeSnapshot()).nodesById);
});
