// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import { loadDailyFlowLearningSnapshot } from '../../lib/core/flow/dailyFlowLearningSnapshot.js';
import { createSqliteDailyFlowStore } from '../../lib/core/flow/dailyFlowSqliteStore.js';
import { readCycleRows, readDailyFlow } from '../../lib/core/flow/dailyFlowStorage.js';
import { readDailyFlowView } from '../../lib/core/flow/dailyFlowView.js';
import { readDeepDiveBatch } from '../../lib/core/flow/deepDiveFlow.js';
import { orderFsrsReviewNodes } from '../../lib/core/review/queue/reviewQueuePlanner.js';
import type { DbPort } from '../../lib/core/sync/dbPort.js';

import { addNode, now } from './diveDailyFlow.testSupport.js';
import { deepLibrary, deepSettings, schedule } from './diveDeepFlow.testSupport.js';
import { closeLibraries } from './syncLibrary.testSupport.js';

afterEach(closeLibraries);

it('takes the earliest coming day as one ordered batch and grades it without moving today’s list', async () => {
  const { peer, target, grade, step, clearRegular, facts, commit } = await deepLibrary();
  await target('2026-11-10');
  const global = (await readDailyFlow(peer.port).then(stored => stored?.session)) ?? null;
  expect(global).toBeNull();
  const checkpoint = await clearRegular();
  expect(checkpoint).toMatchObject({ currentNodeId: null, dive: { phase: 'today', deepAvailable: true } });
  const before = (await readDailyFlow(peer.port))!.session;
  const rows = await readCycleRows(peer.port);

  const entered = await step(checkpoint, 'deep');
  const snapshot = await loadDailyFlowLearningSnapshot(peer.port, 'desktop');
  const config = deepSettings(peer.file);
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
  expect(second.session).toMatchObject({ currentNodeId: 'later', dive: { phase: 'deep', memberIds: ['later'], position: 1 } });
  expect((await facts()).nodesById[expected[0]!]!.review).toMatchObject({ lastReviewAt: now });
  expect(peer.db.prepare("SELECT COUNT(*) AS count FROM review_log WHERE op_id IN ('deep-1','deep-2')").get()).toEqual({ count: 2 });

  const after = (await readDailyFlow(peer.port))!.session;
  expect(after).toMatchObject({ currentNodeId: before.currentNodeId, reviewedItemCount: 3 });
  expect(after.cycle).toMatchObject({ scanAfter: before.cycle!.scanAfter, lapLimit: before.cycle!.lapLimit,
    tailKey: before.cycle!.tailKey, remaining: before.cycle!.remaining });
  expect(await readCycleRows(peer.port)).toEqual(rows);

  const last = await grade(second.session, 'deep-3');
  expect(last.session).toMatchObject({ currentNodeId: null, dive: { phase: 'deep', stop: 'finished' } });
  expect(last.session.dive).not.toHaveProperty('deepAvailable');
});

it('offers deep dive only while the target is enabled and outside reading-only', async () => {
  const { dive, open, target, step, clearRegular, grade } = await deepLibrary();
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
  const { peer, dive } = await deepLibrary();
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
  const batch = await readDeepDiveBatch(store, members, now, deepSettings(peer.file));
  console.info(`deep dive batch: members=${members.length} batch=${batch.length} ms=${(performance.now() - started).toFixed(1)}`);
  expect(batch).toHaveLength(52);
  expect(Math.max(...loaded)).toBeLessThan(250);
});
