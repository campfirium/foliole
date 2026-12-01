// @vitest-environment node
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { toWorkspaceNativeNodeVersion } from '../../lib/core/database/workspaceNodeSyncVersion';
import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor';
import { DEFAULT_REVIEW_SCHEDULER_SETTINGS, hydrateCurrentReviewSchedulerSettings } from '../features/settings/model/reviewSchedulerSettings';
import { companionDailyFlowPersistence, openCompanionDailyFlow } from '../shared/platform/companion/runtime/companionDailyFlow';
import { commitCompanionFlowHistory, loadCompanionFlowHistory, replayCompanionFlowHistory } from '../shared/platform/companion/runtime/companionFlowHistory';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { writeIosCompanionDatabase } from '../shared/platform/companion/runtime/iosCompanionActiveDatabase';
import { saveIosReadingWithDb } from '../shared/platform/companion/runtime/iosCompanionActiveDatabaseWrites';
import { closeIosCompanionDatabase, initializeIosCompanionDatabase } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { loadCompanionReviewSettings, saveCompanionReviewSettings } from '../shared/platform/companion/settings/companionReviewSchedulerSettingsRepository';
import { createFakeCapacitorDatabaseManager } from '../shared/platform/companionSyncNodeVersionsTestSupport';
import { toReadingPayload } from '../shared/platform/companionSyncStateWriters';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';
import type { ReviewSessionState } from '../store/workspaceStoreTypes';

import { createCompanionFlowHistoryEntry } from './companionFlowHistoryEntry';
import { persistFlowMutation } from './companionFlowMutation';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

const now = '2026-10-26T08:00:00.000Z';
const key = 'flow_history:daily-reading';
let library: Awaited<ReturnType<typeof createSearchLibrary>>;
let session: ReviewSessionState;
const snapshot = async () => (await loadCompanionWorkspaceSyncState()).workspace_snapshot!;
beforeEach(async () => {
  hydrateCurrentReviewSchedulerSettings(DEFAULT_REVIEW_SCHEDULER_SETTINGS);
  library = await createSearchLibrary(0);
  const records = await Promise.all(Array.from({ length: 8 }, (_, i) => toWorkspaceNativeNodeVersion({
    id: `node-${i}`, title: `Node ${i}`, content: `Content ${i}`, kind: 'topic',
    parentNodeId: null, reveal: null, anchorLink: null,
    isTitleManual: true, hideTitleHeading: false, reading: null, review: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: now }, 'remote', `base-${i}`)));
  await writeIosCompanionDatabase(db => applySyncNodesWithDbPort(db, records, { enqueueSearchInvalidations: false }), { kind: 'business' });
  session = (await openCompanionDailyFlow({ now, mode: 'recommended' })).session;
});
afterEach(async () => { vi.restoreAllMocks(); await library.close(); });

function nextPersistedTopic() {
  const row = library.database.prepare(`SELECT node_id FROM daily_flow_entries WHERE active=1
    AND order_key > (SELECT order_key FROM daily_flow_entries WHERE node_id=?) ORDER BY order_key LIMIT 1`)
    .get(session.currentNodeId) as { node_id: string };
  return row.node_id;
}

async function act(action: 'read' | 'later' | 'dismiss', stamp = now, initial?: Awaited<ReturnType<typeof snapshot>>) {
  return persistFlowMutation({ action, nodeId: session.currentNodeId!, now: stamp,
    snapshot: initial ?? await snapshot(), history: { key, mode: 'recommended', session } });
}

async function reopen() {
  await closeIosCompanionDatabase();
  const database = new Database(path.join(library.root, 'library.db'));
  await initializeIosCompanionDatabase({ booted_at: now, database_path: null, database_ready: false,
    host_name: 'Search', runtime_kind: 'android-capacitor' }, createFakeCapacitorDatabaseManager(database, true, () => {}));
}

it.each(['read', 'later', 'dismiss'] as const)('%s reads locally and restores mobile history after reopening the database', async action => {
  const before = structuredClone(session);
  const next = nextPersistedTopic();
  const reads = vi.spyOn(companionDailyFlowPersistence, 'snapshot');
  session = (await act(action)).session!;
  const after = structuredClone(session);
  expect(after.currentNodeId).toBe(next);
  expect(after.cycle?.remaining).toBe(before.cycle!.remaining - 1);
  expect(reads.mock.calls.every(call => call[1] !== undefined && call[1].length <= 32)).toBe(true);
  const reading = (await snapshot()).nodesById[before.currentNodeId!]!.reading;
  await reopen();
  session = (await openCompanionDailyFlow({ now, mode: 'recommended' })).session;
  expect(session.queueNodeIds).toEqual(after.queueNodeIds);
  expect((await loadCompanionFlowHistory(key)).undoStack).toHaveLength(1);
  session = (await replayCompanionFlowHistory(key, 'undo', session))!;
  expect(session.currentNodeId).toBe(before.currentNodeId);
  expect((await snapshot()).nodesById[before.currentNodeId!]!.reading).toBeNull();
  session = (await replayCompanionFlowHistory(key, 'redo', session))!;
  expect(session.queueNodeIds).toEqual(after.queueNodeIds);
  expect((await snapshot()).nodesById[before.currentNodeId!]!.reading).toEqual(reading);
});

it.each(['read', 'later', 'dismiss'] as const)('%s commits facts, daily progress and mobile history atomically and deduplicates a lost receipt', async action => {
  const before = structuredClone(session);
  const next = nextPersistedTopic();
  const initial = await snapshot();
  library.database.exec("CREATE TRIGGER reject_daily BEFORE INSERT ON daily_flow_operations BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  await expect(act(action, now, initial)).rejects.toThrow();
  expect((await snapshot()).nodesById[before.currentNodeId!]!.reading).toBeNull();
  expect((await loadCompanionFlowHistory(key)).undoStack).toEqual([]);
  expect((await openCompanionDailyFlow({ now, mode: 'recommended' })).session).toEqual(before);
  library.database.exec('DROP TRIGGER reject_daily');
  const commit = library.connection.commitTransaction.bind(library.connection);
  vi.spyOn(library.connection, 'commitTransaction').mockImplementationOnce(async () => {
    await commit();
    throw new Error('commit_receipt_lost');
  });
  await expect(act(action, now, initial)).rejects.toThrow();
  const committed = (await snapshot()).nodesById[before.currentNodeId!]!.reading;
  session = (await act(action, '2026-10-26T08:01:00.000Z', initial)).session!;
  expect((await snapshot()).nodesById[before.currentNodeId!]!.reading).toEqual(committed);
  expect((await loadCompanionFlowHistory(key)).undoStack).toHaveLength(1);
  expect(library.database.prepare('SELECT * FROM daily_flow_operations').all()).toHaveLength(1);
  expect(session.currentNodeId).toBe(next);
  expect(session.readTopicCount).toBe((before.readTopicCount ?? 0) + 1);
});

it.each(['read', 'later', 'dismiss'] as const)('%s rejects a stale target and preserves an unrelated external edit', async action => {
  const initial = await snapshot();
  const target = session.currentNodeId!;
  library.database.prepare("UPDATE nodes SET title='Concurrent edit' WHERE id=?").run(nextPersistedTopic());
  library.database.prepare('UPDATE nodes SET deleted_at=? WHERE id=?').run(now, target);
  await expect(act(action, now, initial)).rejects.toThrow('daily_flow_learning_changed');
  expect((await snapshot()).nodesById[target]!.reading).toBeNull();
  expect((await loadCompanionFlowHistory(key)).undoStack).toEqual([]);
  session = (await openCompanionDailyFlow({ now, mode: 'recommended' })).session;
  expect(session.queueNodeIds).not.toContain(target);
  session = (await act(action)).session!;
  expect((await snapshot()).nodesById[initial.nodeOrder.find(id => id !== target)!]!.title).toBeDefined();
  await reopen();
  const disk = await snapshot();
  expect(Object.values(disk.nodesById).some(node => node.title === 'Concurrent edit')).toBe(true);
  expect((await openCompanionDailyFlow({ now, mode: 'recommended' })).session.queueNodeIds).toEqual(session.queueNodeIds);
});

it.each(['read', 'later'] as const)('%s uses the configured short interval and takes the topic first once its time arrives', async action => {
  const target = session.currentNodeId!;
  const previous = { intervalDurationMs: 60000, intervalGrowthFactor: 4, lastHandledAt: now,
    nextAt: now, priority: 9, readingPosition: 0, repetitionCount: 1, state: 'active' as const };
  await writeIosCompanionDatabase(db => saveIosReadingWithDb(db, { node_id: target, reading_json: JSON.stringify(toReadingPayload(previous)) }), { kind: 'business' });
  hydrateCurrentReviewSchedulerSettings({ ...DEFAULT_REVIEW_SCHEDULER_SETTINGS, pushQueue: {
    ...DEFAULT_REVIEW_SCHEDULER_SETTINGS.pushQueue, readingInitialIntervalMs: 60000,
    readingIntervalGrowthFactorRange: { min: 4, max: 4 } } });
  session = (await openCompanionDailyFlow({ now, mode: 'reading-only', preferredNodeId: target })).session;
  expect(session.currentNodeId).toBe(target);
  session = (await act(action)).session!;
  const reading = (await snapshot()).nodesById[target]!.reading!;
  expect(reading.intervalDurationMs).toBe(action === 'read' ? 240000 : 120000);
  const queued = (library.database.prepare('SELECT node_id FROM daily_flow_entries WHERE active=1 AND initial_task=1 ORDER BY order_key').all() as { node_id: string }[]).map(row => row.node_id);
  for (const id of queued) {
    expect(session.currentNodeId).toBe(id);
    const state = await snapshot();
    const saved = await commitCompanionFlowHistory({ key, mode: 'reading-only', entry: createCompanionFlowHistoryEntry({
      action: 'soon', nodeId: id, now, before: state, after: state, history: { key, mode: 'reading-only', session } }) });
    if (typeof saved !== 'object' || !('session' in saved)) throw new Error('missing_session');
    session = saved.session;
  }
  expect(session.currentNodeId).toBe(queued[0]);
  // The due same-day topic comes from the time queue before the rest of the traversal.
  session = (await act('read', reading.nextAt)).session!;
  expect(session.currentNodeId).toBe(target);
  await reopen();
  expect((await openCompanionDailyFlow({ now: reading.nextAt, mode: 'reading-only' })).session.currentNodeId).toBe(target);
});

it('Dismiss releases the related sequential topic and restores both facts with persisted mobile history', async () => {
  const first = 'node-0';
  const second = 'node-1';
  const source = await toWorkspaceNativeNodeVersion({ id: 'source', title: 'Source', content: '', kind: 'folder',
    parentNodeId: null, reveal: null, anchorLink: null, isTitleManual: true, hideTitleHeading: false,
    reading: null, review: null, sequentialReadingEnabled: true, createdAt: now, updatedAt: now }, 'remote', 'source');
  await writeIosCompanionDatabase(db => applySyncNodesWithDbPort(db, [source], { enqueueSearchInvalidations: false }), { kind: 'business' });
  library.database.prepare("UPDATE nodes SET shelved_at=? WHERE id NOT IN ('node-0','node-1','source')").run(now);
  library.database.prepare('UPDATE nodes SET parent_id=? WHERE id IN (?,?)').run('source', first, second);
  const locked = { intervalDurationMs: 60000, intervalGrowthFactor: 2, lastHandledAt: now,
    nextAt: now, priority: 9, readingPosition: 0, repetitionCount: 0, state: 'locked' as const };
  await writeIosCompanionDatabase(db => saveIosReadingWithDb(db, { node_id: second, reading_json: JSON.stringify(toReadingPayload(locked)) }), { kind: 'business' });
  session = (await openCompanionDailyFlow({ now, mode: 'reading-only', preferredNodeId: first })).session;
  expect(session.currentNodeId).toBe(first);
  session = (await act('dismiss')).session!;
  expect((await snapshot()).nodesById[second]!.reading!.state).toBe('active');
  expect(session.currentNodeId).toBe(second);
  await reopen();
  session = (await openCompanionDailyFlow({ now, mode: 'reading-only' })).session;
  session = (await replayCompanionFlowHistory(key, 'undo', session))!;
  expect((await snapshot()).nodesById[second]!.reading!.state).toBe('locked');
  expect((await snapshot()).nodesById[first]!.reading).toBeNull();
  session = (await replayCompanionFlowHistory(key, 'redo', session))!;
  expect(session.currentNodeId).toBe(second);
  expect((await snapshot()).nodesById[first]!.reading!.state).toBe('dismissed');
  expect((await snapshot()).nodesById[second]!.reading!.state).toBe('active');
});

it.each([['read', 'locked'], ['read', 'active'], ['read', 'new'], ['dismiss', 'locked']] as const)(
  '%s puts the %s next chapter before the existing queue and resumes its order', async (action, state) => {
  const first = session.currentNodeId!;
  const originalNext = nextPersistedTopic();
  if (state === 'active') {
    library.database.prepare("UPDATE nodes SET kind='item', reveal='Answer' WHERE id=?").run(originalNext);
    library.database.exec("UPDATE daily_flow_state SET session_json=json_set(session_json, '$.cycle.reviewRemaining', 1)");
  }
  const second = ['node-7', 'node-6', 'node-5'].find(id => id !== first && id !== originalNext)!;
  const source = await toWorkspaceNativeNodeVersion({ id: 'book', title: 'Book', content: '', kind: 'folder',
    parentNodeId: null, reveal: null, anchorLink: null, isTitleManual: true, hideTitleHeading: false,
    reading: null, review: null, sequentialReadingEnabled: true, createdAt: now, updatedAt: now }, 'remote', 'book');
  await writeIosCompanionDatabase(db => applySyncNodesWithDbPort(db, [source], { enqueueSearchInvalidations: false }), { kind: 'business' });
  library.database.prepare('UPDATE nodes SET parent_id=?, title=? WHERE id=?').run('book', '1', first);
  library.database.prepare('UPDATE nodes SET parent_id=?, title=? WHERE id=?').run('book', '2', second);
  if (state !== 'active') {
    const reading = { intervalDurationMs: 60000, intervalGrowthFactor: 2, lastHandledAt: now,
      nextAt: '2026-11-26T08:00:00.000Z', priority: 9, readingPosition: 0, repetitionCount: 0,
      state: state === 'locked' ? 'locked' as const : 'active' as const };
    await writeIosCompanionDatabase(db => saveIosReadingWithDb(db, { node_id: second, reading_json: JSON.stringify(toReadingPayload(reading)) }), { kind: 'business' });
  }
  if (state === 'new') library.database.prepare('DELETE FROM daily_flow_entries WHERE node_id=?').run(second);
  session = (await openCompanionDailyFlow({ now, mode: 'recommended', preferredNodeId: first })).session;
  const { getCompanionReadIntents } = await import('../shared/platform/companion/runtime/companionReadIntents');
  const accepted = action === 'read'
    ? (await (await getCompanionReadIntents()).accept({ session, now, mode: 'recommended', historyKey: key,
      snapshot: await snapshot(), nextTopicId: second })).session
    : (await persistFlowMutation({ action, nodeId: first, now, nextTopicId: second,
      snapshot: await snapshot(), history: { key, mode: 'recommended', session } })).session!;
  expect(accepted.currentNodeId).toBe(second);
  const handled = (await snapshot()).nodesById[first]!.reading!.state;
  expect(handled).toBe(action === 'dismiss' ? 'dismissed' : 'active');
  expect((await snapshot()).nodesById[second]!.reading?.state).toBe('active');
  await reopen();
  session = (await openCompanionDailyFlow({ now, mode: 'recommended' })).session;
  expect(session.currentNodeId).toBe(second);
  session = (await replayCompanionFlowHistory(key, 'undo', session))!;
  expect(session.currentNodeId).toBe(first);
  if (action === 'dismiss') expect((await snapshot()).nodesById[second]!.reading!.state).toBe('locked');
  session = (await replayCompanionFlowHistory(key, 'redo', session))!;
  expect(session.currentNodeId).toBe(second);
  expect((await snapshot()).nodesById[first]!.reading!.state).toBe(handled);
  session = (await act('read')).session!;
  expect(session.currentNodeId).toBe(originalNext);
});

it('keeps only the new due time from fixed Later and resumes the regular Read interval', async () => {
  const target = session.currentNodeId!;
  const previous = { intervalDurationMs: 60000, intervalGrowthFactor: 4, lastHandledAt: '2026-10-26T07:00:00.000Z',
    nextAt: now, priority: 9, readingPosition: 0, repetitionCount: 1, state: 'active' as const };
  await writeIosCompanionDatabase(db => saveIosReadingWithDb(db, { node_id: target, reading_json: JSON.stringify(toReadingPayload(previous)) }), { kind: 'business' });
  await saveCompanionReviewSettings({ readingLaterDays: 3, pushQueue: {
    readingInitialIntervalMs: 60000, readingIntervalGrowthFactorRange: { min: 4, max: 4 }
  } });
  await reopen();
  expect((await loadCompanionReviewSettings()).readingLaterDays).toBe(3);
  session = (await openCompanionDailyFlow({ now, mode: 'recommended', preserveCurrent: true })).session;
  expect(session.currentNodeId).toBe(target);
  session = (await act('later')).session!;
  expect(session.currentNodeId).not.toBe(target);
  const due = '2026-10-29T08:00:00.000Z';
  const reading = async () => (await snapshot()).nodesById[target]!.reading;
  expect(await reading()).toEqual({ ...previous, nextAt: due });
  session = (await openCompanionDailyFlow({ now: due, mode: 'recommended' })).session;
  for (let remaining = session.cycle!.remaining; remaining > 0; remaining--) {
    if (session.currentNodeId === target) break;
    session = (await act('read', due)).session!;
  }
  expect(session.currentNodeId).toBe(target);
  await act('read', due);
  expect(await reading()).toMatchObject({
    intervalDurationMs: 240000, intervalGrowthFactor: 4, repetitionCount: 2, nextAt: '2026-10-29T08:04:00.000Z'
  });
});
