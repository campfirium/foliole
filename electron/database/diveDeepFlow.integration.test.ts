// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import type { DailyFlowCommitArgs } from '../../lib/core/flow/dailyFlowContract.js';
import { loadDailyFlowLearningSnapshot } from '../../lib/core/flow/dailyFlowLearningSnapshot.js';
import type { DailyFlowSession } from '../../lib/core/flow/dailyFlowSession.js';
import { createSqliteDailyFlowStore } from '../../lib/core/flow/dailyFlowSqliteStore.js';
import { readCycleRows, readDailyFlow } from '../../lib/core/flow/dailyFlowStorage.js';
import { readDailyFlowView } from '../../lib/core/flow/dailyFlowView.js';
import { readDeepDiveBatch } from '../../lib/core/flow/deepDiveFlow.js';
import { diveTargetKey } from '../../lib/core/nodes/diveTarget.js';
import { orderFsrsReviewNodes } from '../../lib/core/review/queue/reviewQueuePlanner.js';
import { DEFAULT_REVIEW_SCHEDULER_SETTINGS } from '../../lib/core/review/settings.js';
import { createInitialSchedulerCard } from '../../lib/core/review/types.js';
import type { DbPort } from '../../lib/core/sync/dbPort.js';

import { addNode, now, scheduler, setup } from './diveDailyFlow.testSupport.js';
import { writeJsonSetting } from './settingsStore.js';
import { closeLibraries, type Peer } from './syncLibrary.testSupport.js';

afterEach(closeLibraries);

const settings = (scope: string) => ({ scope, newDayStartsAtHour: 4, pushQueue: DEFAULT_REVIEW_SCHEDULER_SETTINGS.pushQueue });

function schedule(peer: Peer, id: string, due: string, lastReviewAt: string | null = null) {
  peer.db.prepare(`INSERT OR REPLACE INTO node_review (node_id, due, last_review_at, state, stability, difficulty,
    elapsed_days, scheduled_days, reps, lapses) VALUES (?, ?, ?, ?, ?, 5, 0, ?, ?, 0)`)
    .run(id, due, lastReviewAt, lastReviewAt ? 2 : 0, lastReviewAt ? 5 : 0, lastReviewAt ? 5 : 0, lastReviewAt ? 1 : 0);
}

async function library() {
  const flow = await setup('item');
  const { peer } = flow;
  for (const id of ['learned', 'fresh', 'later', 'done-today', 'dismissed']) addNode(peer, id, 5, 'item', 'topic-a');
  for (const id of ['b', 'c', 'd']) schedule(peer, id, '2026-11-20T12:00:00.000Z', '2026-10-20T12:00:00.000Z');
  schedule(peer, 'a', now);
  schedule(peer, 'learned', '2026-10-30T12:00:00.000Z', '2026-10-25T12:00:00.000Z');
  schedule(peer, 'fresh', '2026-10-30T12:00:00.000Z');
  schedule(peer, 'later', '2026-11-02T12:00:00.000Z', '2026-10-20T12:00:00.000Z');
  schedule(peer, 'done-today', '2026-10-29T12:00:00.000Z', now);
  schedule(peer, 'dismissed', '2026-10-29T12:00:00.000Z');
  peer.db.prepare(`INSERT INTO node_reading (node_id, last_handled_at, next_at, priority, repetition_count, state)
    VALUES ('dismissed', ?, ?, 5, 0, 'dismissed')`).run(now, now);
  const dive = flow.scope(['topic-a']);
  const target = (targetDate: string | null) => peer.driver.transaction(transaction => writeJsonSetting(transaction,
    diveTargetKey(dive.id), targetDate ? { targetDate, leadDays: 21 } : null, now));
  const grade = async (source: DailyFlowSession, opId: string) => {
    const nodeId = source.currentNodeId!;
    const before = (await flow.facts()).nodesById[nodeId]!.review ?? null;
    const cardBefore = createInitialSchedulerCard(now);
    const command: DailyFlowCommitArgs = { opId, now, token: source.daily!, sourceSession: source,
      grade: { nodeId, before, grade: 3, reviewedAt: now, schedulerVersion: 'test', cardBefore,
        cardAfter: scheduler.grade({ card: cardBefore, rating: 'Good', now }).card } };
    return { command, session: (await flow.commit(command)).session };
  };
  const step = async (seed: DailyFlowSession, diveStep: 'continue' | 'deep') =>
    (await flow.open({ dive, seed, diveStep })).session;
  const clearRegular = async () => {
    const start = (await flow.open({ dive })).session;
    expect(start.currentNodeId).toBe('a');
    const initialStop = (await grade(start, 'regular-a')).session;
    expect(initialStop.dive).not.toHaveProperty('deepAvailable');
    return step(initialStop, 'continue');
  };
  return { ...flow, dive, target, grade, step, clearRegular };
}

it('takes the earliest coming day as one ordered batch and grades it without moving today’s list', async () => {
  const { peer, target, grade, step, clearRegular, facts, commit } = await library();
  await target('2026-11-10');
  const global = (await readDailyFlow(peer.port).then(stored => stored?.session)) ?? null;
  expect(global).toBeNull();
  const checkpoint = await clearRegular();
  expect(checkpoint).toMatchObject({ currentNodeId: null, dive: { phase: 'today', deepAvailable: true } });
  const before = (await readDailyFlow(peer.port))!.session;
  const rows = await readCycleRows(peer.port);

  const entered = await step(checkpoint, 'deep');
  const snapshot = await loadDailyFlowLearningSnapshot(peer.port, 'desktop');
  const config = settings(peer.file);
  const expected = orderFsrsReviewNodes({ ...snapshot, nodeOrder: ['fresh', 'learned'], now, pushQueueRules: config.pushQueue,
    newDayStartsAtHour: 4, readingDayStartsAtHour: 4 });
  expect(entered).toMatchObject({ currentNodeId: expected[0],
    dive: { phase: 'deep', memberIds: expected, position: 1, limit: 2, stop: null } });
  const view = await readDailyFlowView(peer.port, { now, mode: 'review-first', includeEntries: true,
    dive: { id: entered.dive!.id, mode: 'review-first', phase: 'deep', position: 1, limit: 2,
      currentNodeId: entered.currentNodeId, memberIds: expected, revisitIds: [], stopped: false } },
  config, { learningSnapshot: (db: DbPort, ids?: readonly string[]) => loadDailyFlowLearningSnapshot(db, 'desktop', ids) } as never);
  expect(view).toMatchObject({ status: 'ready', nodeIds: expected });

  const first = await grade(entered, 'deep-1');
  expect(first.session).toMatchObject({ currentNodeId: expected[1], dive: { position: 2, memberIds: expected } });
  expect(await commit(first.command)).toMatchObject({ replayed: true, session: { currentNodeId: expected[1] } });
  const second = await grade(first.session, 'deep-2');
  expect(second.session).toMatchObject({ currentNodeId: null, dive: { phase: 'deep', stop: 'finished', deepAvailable: true } });
  expect((await facts()).nodesById[expected[0]!]!.review).toMatchObject({ lastReviewAt: now });
  expect(peer.db.prepare("SELECT COUNT(*) AS count FROM review_log WHERE op_id IN ('deep-1','deep-2')").get()).toEqual({ count: 2 });

  const after = (await readDailyFlow(peer.port))!.session;
  expect(after).toMatchObject({ currentNodeId: before.currentNodeId, reviewedItemCount: 3 });
  expect(after.cycle).toMatchObject({ scanAfter: before.cycle!.scanAfter, lapLimit: before.cycle!.lapLimit,
    tailKey: before.cycle!.tailKey, remaining: before.cycle!.remaining });
  expect(await readCycleRows(peer.port)).toEqual(rows);

  const nextBatch = await step(second.session, 'deep');
  expect(nextBatch).toMatchObject({ currentNodeId: 'later', dive: { phase: 'deep', memberIds: ['later'] } });
});

it('offers deep dive only while the target is enabled and outside reading-only', async () => {
  const { dive, open, target, step, clearRegular, grade } = await library();
  const checkpoint = await clearRegular();
  expect(checkpoint.dive).not.toHaveProperty('deepAvailable');
  expect((await step(checkpoint, 'deep')).dive).toMatchObject({ phase: 'today' });
  await target('2027-03-01');
  expect((await open({ dive, seed: checkpoint })).session.dive).not.toHaveProperty('deepAvailable');
  await target('2026-11-10');
  const enabled = (await open({ dive, seed: checkpoint })).session;
  expect(enabled.dive).toMatchObject({ phase: 'today', deepAvailable: true });
  const reading = (await open({ dive, mode: 'reading-only' })).session;
  expect(reading.dive).not.toHaveProperty('deepAvailable');
  const entered = await step(enabled, 'deep');
  await expect(grade({ ...entered, currentNodeId: 'later' }, 'outside-batch')).rejects.toThrow('daily_flow_learning_changed');
});

it('computes a batch for thousands of members without reading the later days', async () => {
  const { peer, dive } = await library();
  peer.db.transaction(() => {
    for (let index = 0; index < 5000; index++) {
      const id = `bulk-${index}`;
      addNode(peer, id, 5, 'item', 'topic-a');
      schedule(peer, id, new Date(Date.parse('2026-10-30T12:00:00.000Z') + (index % 100) * 86_400_000).toISOString(),
        '2026-10-20T12:00:00.000Z');
    }
  })();
  const loaded: number[] = [];
  const store = createSqliteDailyFlowStore(peer.port, { learningSnapshot: (db: DbPort, ids?: readonly string[]) => {
    loaded.push(ids?.length ?? 0);
    return loadDailyFlowLearningSnapshot(db, 'desktop', ids);
  } } as never);
  const members = await store.readDiveMembers!(dive.id);
  const started = performance.now();
  const batch = await readDeepDiveBatch(store, members, now, settings(peer.file));
  console.info(`deep dive batch: members=${members.length} batch=${batch.length} ms=${(performance.now() - started).toFixed(1)}`);
  expect(batch).toHaveLength(52);
  expect(Math.max(...loaded)).toBeLessThan(250);
});
