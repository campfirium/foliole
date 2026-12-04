// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { sqlRecording } from '../../lib/core/diagnostics/sqlRecording';
import { collectTopicDismissIds } from '../features/nodes/model/nodeDismissTargets';
import { refreshCompanionWorkspaceAfterMutation } from '../shared/platform/companion/companionWorkspaceRepository';
import { createSearchLibrary, recordAfterPendingBodyReleases } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { dismissCompanionTopicBranch } from '../shared/platform/companion/runtime/companionTopicBranchDismiss';
import { unshelveCompanionBatch } from '../shared/platform/companion/runtime/companionWorkspaceBatchLearning';
import { moveCompanionBatch } from '../shared/platform/companion/runtime/companionWorkspaceBatchMove';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { deriveCompanionWriteNodeOrder } from '../shared/platform/companion/runtime/companionWriteNodeOrder';
import { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { readCompanionContentSource, saveCompanionContentEdit } from '../shared/platform/companion/editing/companionContentEditing';
import { loadIosCompanionWorkspaceSnapshot } from '../shared/platform/companion/sync/workspace-state/iosCompanionWorkspaceSnapshotStore';
import { saveCompanionSyncNodeReadingRecord } from '../shared/platform/companionSyncStateWriters';
import { collectWorkspaceDismissChanges } from '../store/workspaceDismissChanges';
import { buildWorkspaceMetadataMutation, type WorkspaceMetadataEdit } from '../store/workspaceNodeMetadataMutation';
import { maintainWorkspaceSnapshotSequentialReading } from '../store/workspaceSnapshotSequentialReading';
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

let statements: number | null = null;
const originalBegin = sqlRecording.begin.bind(sqlRecording);
sqlRecording.begin = (sql: string, method: string, host: string) => {
  if (statements !== null) statements += 1;
  return originalBegin(sql, method, host);
};

// A Sequential Reading book on a shelf: chapters with pages, one of them already read, the rest waiting.
const TREE = [['attic', null, 'folder'], ['crate', 'attic', 'topic'], ['x1', 'crate', 'topic'], ['x2', 'crate', 'topic'], ['shelf', null, 'folder'], ['book', 'shelf', 'topic'], ['after', 'shelf', 'topic'],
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

async function enable(sources: readonly string[]) {
  for (const id of sources) library.database.prepare('UPDATE nodes SET sequential_reading_enabled = 1 WHERE id = ?').run(id);
  await refreshCompanionWorkspaceAfterMutation(null);
}

/** The reading changes the same write would plan from the whole library. */
async function wholeLibraryPlan(commands: WorkspaceMetadataEdit[]) {
  const owner = getIosCompanionDatabaseOwner();
  return owner.readSnapshot(async db => {
    const complete = (await loadIosCompanionWorkspaceSnapshot(db))!;
    let after = complete.nodesById;
    for (const command of commands) {
      after = { ...after, ...Object.fromEntries(buildWorkspaceMetadataMutation(command, after, AT).nodes.map(node => [node.id, node])) };
    }
    return Object.fromEntries(maintainWorkspaceSnapshotSequentialReading({ before: complete.nodesById, after,
      changedNodeIds: commands.map(command => command.nodeId), now: AT,
      nodeOrder: await deriveCompanionWriteNodeOrder(db, complete, after) })
      .map(change => [change.nodeId, change.afterReading?.state]));
  });
}

/** Read straight from the table, so choosing a selection is not counted as a library read. */
function versions(ids: string[]) {
  const select = library.database.prepare('SELECT current_version_id AS version FROM nodes WHERE id = ?');
  return ids.map(id => ({ id, version: (select.get(id) as { version: string }).version }));
}

const move = (nodeId: string, parentNodeId: string): WorkspaceMetadataEdit => ({ type: 'move', nodeId, parentNodeId });
const WRITES: [string, WorkspaceMetadataEdit[], () => Promise<unknown>, string[]?][] = [
  ['a move out of the book', [move('p2', 'shelf')], () => mutateCompanionWorkspace(move('p2', 'shelf'))],
  ['a move of a chapter out of the book', [move('ch1', 'shelf')], () => mutateCompanionWorkspace(move('ch1', 'shelf'))],
  ['a move into the book', [move('after', 'ch1')], () => mutateCompanionWorkspace(move('after', 'ch1'))],
  ['a move of a topic with topics below it into the book', [move('crate', 'ch1')], () => mutateCompanionWorkspace(move('crate', 'ch1'))],
  ['a move within the book', [move('q1', 'ch1')], () => mutateCompanionWorkspace(move('q1', 'ch1'))],
  ['a move of the book itself', [move('book', 'attic')], () => mutateCompanionWorkspace(move('book', 'attic'))],
  ['a shelve in the book', [{ type: 'shelve', nodeId: 'p2' }], () => mutateCompanionWorkspace({ type: 'shelve', nodeId: 'p2' })],
  ['a shelve of a chapter', [{ type: 'shelve', nodeId: 'ch1' }], () => mutateCompanionWorkspace({ type: 'shelve', nodeId: 'ch1' })],
  ['a new topic in the book', [{ type: 'create', nodeId: 'new', kind: 'topic', parentNodeId: 'ch1', title: 'new' }],
    () => mutateCompanionWorkspace({ type: 'create', nodeId: 'new', kind: 'topic', parentNodeId: 'ch1', title: 'new' })],
  ['a batch move out of the book', [move('p2', 'shelf'), move('ch2', 'shelf')],
    () => moveCompanionBatch(versions(['p2', 'ch2']), 'shelf')],
  ['a batch unshelve in the book', [{ type: 'unshelve', nodeId: 'p1' }],
    () => unshelveCompanionBatch(versions(['p1'])), ['p1']]
];

for (const sources of [['book'], ['shelf', 'book']]) {
  it.each(WRITES)(`plans %s as the whole library does, sources: ${sources.join(' and ')}`, async (_name, commands, write, shelved) => {
    for (const nodeId of shelved ?? []) await mutateCompanionWorkspace({ type: 'shelve', nodeId });
    await enable(sources);
    const expected = await wholeLibraryPlan(commands);
    const before = await completeSnapshot();
    reads.fullSnapshots = 0;
    await write();
    const refreshed = await refreshCompanionWorkspaceAfterMutation();
    expect(reads.fullSnapshots).toBe(0);
    const complete = await completeSnapshot();
    const changed = Object.fromEntries(Object.keys(complete.nodesById)
      .filter(id => before.nodesById[id] && before.nodesById[id]!.reading?.state !== complete.nodesById[id]!.reading?.state)
      .map(id => [id, complete.nodesById[id]!.reading?.state]));
    const planned = Object.fromEntries(Object.entries(expected).filter(([id]) => before.nodesById[id]));
    expect(changed).toEqual(planned);
    expect(refreshed!.nodesById).toEqual(complete.nodesById);
  });
}

it.each([
  ['the whole book', ['book'], 'book'],
  ['a chapter inside the book', ['book'], 'ch1'],
  ['the whole book inside a Sequential Reading folder', ['shelf', 'book'], 'book']
])('dismisses %s without reading the library, as a whole-library plan would', async (_name, sources, target) => {
  await enable(sources);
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

async function addTopic(id: string, parentNodeId: string) {
  await mutateCompanionWorkspace({ type: 'create', nodeId: id, kind: 'topic', parentNodeId, title: id });
  const source = await readCompanionContentSource(id);
  await saveCompanionContentEdit({ nodeId: id, baseVersionId: source.versionId, versionId: `text-${id}`, content: 'text', updatedAt: AT });
}

async function dismissStatements(rootId: string) {
  const targets = versions([rootId]);
  await recordAfterPendingBodyReleases('dismiss-topic');
  statements = 0;
  try { await dismissCompanionTopicBranch(targets[0]!); } finally { sqlRecording.stop(); }
  const counted = statements;
  statements = null;
  return counted;
}

it('sends as many statements for a long chapter as for a short one', async () => {
  await addTopic('short', 'attic');
  await addTopic('long', 'attic');
  for (const id of ['s1', 's2']) await addTopic(id, 'short');
  for (let index = 0; index < 24; index += 1) await addTopic(`l${index}`, 'long');
  await enable(['short', 'long']);
  expect(await dismissStatements('long')).toBe(await dismissStatements('short'));
  expect(library.database.prepare("SELECT count(*) FROM node_reading WHERE state = 'dismissed' AND node_id LIKE 'l%'").pluck().get()).toBe(25);
});
