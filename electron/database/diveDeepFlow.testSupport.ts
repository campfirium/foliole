import { expect } from 'vitest';

import { saveNodeReviewStateWithSync } from '../../lib/core/database/nodeReviewSyncState.js';
import type { DailyFlowCommitArgs } from '../../lib/core/flow/dailyFlowContract.js';
import type { DailyFlowSession } from '../../lib/core/flow/dailyFlowSession.js';
import { diveTargetKey } from '../../lib/core/nodes/diveTarget.js';
import { DEFAULT_REVIEW_SCHEDULER_SETTINGS } from '../../lib/core/review/settings.js';
import { createInitialSchedulerCard } from '../../lib/core/review/types.js';

import { addNode, now, scheduler, setup } from './diveDailyFlow.testSupport.js';
import { writeJsonSetting } from './settingsStore.js';
import type { Peer } from './syncLibrary.testSupport.js';

export const deepSettings = (scope: string) => ({ scope, newDayStartsAtHour: 4, pushQueue: DEFAULT_REVIEW_SCHEDULER_SETTINGS.pushQueue });

export function schedule(peer: Peer, id: string, due: string, lastReviewAt: string | null = null) {
  saveNodeReviewStateWithSync(peer.driver, { nodeId: id, updatedAt: now, hostName: peer.name,
    review: { due, lastReviewAt, state: lastReviewAt ? 2 : 0, stability: lastReviewAt ? 5 : 0, difficulty: 5,
      elapsedDays: 0, scheduledDays: lastReviewAt ? 5 : 0, reps: lastReviewAt ? 1 : 0, lapses: 0 } });
  // Undo rebuilds a card from its review history, which for an unreviewed one is its first scheduled time.
  if (!lastReviewAt) peer.db.prepare('UPDATE nodes SET initial_review_due = ? WHERE id = ?').run(due, id);
}

export async function deepLibrary() {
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
  const grade = async (source: DailyFlowSession, opId: string, answer: { at?: string; rating?: 'Again' | 'Good' } = {}) => {
    const at = answer.at ?? now;
    const rating = answer.rating ?? 'Good';
    const nodeId = source.currentNodeId!;
    const before = (await flow.facts()).nodesById[nodeId]!.review ?? null;
    // History replay rebuilds the earlier state from this card, so it must describe the stored review.
    const cardBefore = before?.lastReviewAt ? { due: before.due, last_review: before.lastReviewAt,
      state: before.state as 0 | 1 | 2 | 3, stability: before.stability, difficulty: before.difficulty,
      elapsed_days: before.elapsedDays, scheduled_days: before.scheduledDays, reps: before.reps, lapses: before.lapses }
      : { ...createInitialSchedulerCard(at), ...(before ? { due: before.due } : {}) };
    const command: DailyFlowCommitArgs = { opId, now: at, token: source.daily!, sourceSession: source,
      grade: { nodeId, before, grade: rating === 'Again' ? 1 : 3, reviewedAt: at, schedulerVersion: 'test', cardBefore,
        cardAfter: scheduler.grade({ card: cardBefore, rating, now: at }).card } };
    const result = await flow.commit(command);
    return { command, before, after: (await flow.facts()).nodesById[nodeId]!.review!, session: result.session, source: result.sourceSession! };
  };
  const step = async (seed: DailyFlowSession, diveStep: 'continue' | 'deep', at = now) =>
    (await flow.open({ dive, seed, diveStep, now: at })).session;
  const clearRegular = async () => {
    const start = (await flow.open({ dive })).session;
    expect(start.currentNodeId).toBe('a');
    const initialStop = (await grade(start, 'regular-a')).session;
    expect(initialStop.dive).not.toHaveProperty('deepAvailable');
    return step(initialStop, 'continue');
  };
  return { ...flow, dive, target, grade, step, clearRegular };
}
