// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';

import { scheduler } from '../../electron/database/diveDailyFlow.testSupport';
import { createDive } from '../../electron/database/diveRepository';
import { writeJsonSetting } from '../../electron/database/settingsStore';
import { closeLibraries, type Peer } from '../../electron/database/syncLibrary.testSupport';
import { saveNodeReviewStateWithSync } from '../../lib/core/database/nodeReviewSyncState';
import { applyReviewGrade } from '../../lib/core/database/reviewMutations';
import { createSqliteDailyFlowStore } from '../../lib/core/flow/dailyFlowSqliteStore';
import { readDeepDiveBatch } from '../../lib/core/flow/deepDiveFlow';
import { diveTargetKey } from '../../lib/core/nodes/diveTarget';
import { createInitialSchedulerCard } from '../../lib/core/review/types';
import { exchange, node, now, persistence, publish, settings, setupPeers } from '../test/dailyFlowExceptions.testSupport';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});
afterEach(closeLibraries);

const later = '2026-11-20T12:00:00.000Z';
const unseen = { due: later, lastReviewAt: null, state: 0 as const, stability: 0, difficulty: 5, elapsedDays: 0,
  scheduledDays: 0, reps: 0, lapses: 0 };

function firstGrade() {
  const cardBefore = { ...createInitialSchedulerCard(now), due: later };
  return { grade: 3 as const, reviewedAt: now, schedulerVersion: 'test', cardBefore,
    cardAfter: scheduler.grade({ card: cardBefore, rating: 'Good', now }).card };
}

async function deepBatch(peer: Peer, diveId: string) {
  const store = createSqliteDailyFlowStore(peer.port, persistence);
  return (await readDeepDiveBatch(store, await store.readDiveMembers!(diveId), now, settings(peer))).sort();
}

const storedReview = (peer: Peer, id: string) =>
  peer.db.prepare('SELECT due, last_review_at FROM node_review WHERE node_id=?').get(id);

it('keeps cards studied on one device out of Deep Dive on the other, and leaves due dates alone when a date is set', async () => {
  const [desktop, mobile] = await setupPeers();
  node(desktop, 'source', 'topic');
  for (const id of ['b', 'c']) {
    node(desktop, id, 'item', 'source');
    saveNodeReviewStateWithSync(desktop.driver, { nodeId: id, review: unseen, updatedAt: now, hostName: desktop.name });
    desktop.db.prepare('UPDATE nodes SET initial_review_due=? WHERE id=?').run(later, id);
    publish(desktop, id);
  }
  const diveId = createDive(desktop.db, 'Dated Dive', ['source']).id;
  publish(desktop, diveId);
  desktop.driver.transaction(transaction => writeJsonSetting(transaction, diveTargetKey(diveId),
    { targetDate: '2026-11-01', leadDays: 21 }, now));
  await exchange(desktop, mobile);
  for (const peer of [desktop, mobile]) {
    for (const id of ['b', 'c']) expect(storedReview(peer, id)).toEqual({ due: later, last_review_at: null });
    expect(await deepBatch(peer, diveId)).toEqual(['b', 'c']);
  }

  await persistence.grade(mobile.port, { nodeId: 'b', before: unseen, ...firstGrade() }, 'phone-deep');
  await exchange(mobile, desktop);
  expect(storedReview(desktop, 'b')).toMatchObject({ last_review_at: now });
  expect(await deepBatch(desktop, diveId)).toEqual(['c']);

  applyReviewGrade(desktop.driver, { opId: 'desktop-deep', nodeId: 'c', ...firstGrade() },
    { hostName: desktop.name, createId: () => 'desktop-deep-log' });
  await exchange(desktop, mobile);
  expect(storedReview(mobile, 'c')).toMatchObject({ last_review_at: now });
  expect(await deepBatch(mobile, diveId)).toEqual([]);
});
