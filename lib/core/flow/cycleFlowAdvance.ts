import { isFsrsReviewItemNode } from '../review/reviewItemKind.js';

import { cycleChanges } from './cycleFlowChanges.js';
import { chooseCycleCurrent, isCycleCurrentReady } from './cycleFlowOpen.js';
import { deriveCycleReadiness, withCycleReadiness } from './cycleFlowReadiness.js';
import { selectCycleSuccessor } from './cycleFlowSelection.js';
import { allocateCycleKey, copyCycleNavigation } from './cycleFlowState.js';
import type { DailyFlowCommitArgs, DailyFlowSettings, DailyFlowLearningSnapshot } from './dailyFlowContract.js';
import { fullDayCandidates } from './dailyFlowPlanning.js';
import type { DailyFlowSession } from './dailyFlowSession.js';
import { DAILY_FLOW_NO_OTHER_TOPICS } from './dailyFlowSoonOutcome.js';
import type { DailyFlowStore } from './dailyFlowStore.js';
import { calculateReviewStepElapsedMs, resolveEarliestReviewDueAt } from './flowSessionProgress.js';

export async function advanceCycleFlow(db: DailyFlowStore, source: DailyFlowSession, args: DailyFlowCommitArgs,
  snapshot: DailyFlowLearningSnapshot, settings: DailyFlowSettings,
  mode: Parameters<typeof chooseCycleCurrent>[2], globalNavigation?: DailyFlowSession) {
  const cycle = { ...source.cycle! };
  delete cycle.change;
  const changes = cycleChanges(cycle);
  const ids = [...new Set([args.grade?.nodeId, ...(args.readings ?? []).map(value => value.nodeId)]
    .filter((id): id is string => Boolean(id)))];
  const rows = new Map((await db.readRows(ids)).map(row => [row.node_id, row]));
  const eligible = new Set(fullDayCandidates(snapshot, args.now, settings));
  const current = source.currentNodeId!;
  const nextReading = args.nextReadingNodeId;
  const currentRow = rows.get(current);
  if (nextReading && (!currentRow?.active || currentRow.order_key !== (source.dive?.position ?? cycle.scanAfter) ||
    !eligible.has(nextReading) || mode === 'review-first')) throw new Error('daily_flow_learning_changed');
  if (!source.dive && args.readingAction === 'soon' && currentRow?.cohort === 'soon') {
    const other = await selectCycleSuccessor(db, { ...cycle }, { mode, now: args.now, settings, excluded: current });
    if (!other) throw new Error(DAILY_FLOW_NO_OTHER_TOPICS);
    // Recheck the successor at commit time when a prepared window would return the same topic.
    if (db.preparedNavigation?.next.currentNodeId === current) db.preparedNavigation = undefined;
  }
  for (const id of ids) {
    const before = rows.get(id);
    const active = eligible.has(id) || (id === current && args.readingAction === 'soon');
    if (id === nextReading) {
      // The current slot is consumed by this Read. Reusing it leaves every other queued position in place.
      changes.set(before, { node_id: id, order_key: currentRow!.order_key, active: 1,
        handled: before?.handled ?? 0, cohort: before?.cohort ?? 'none', initial_task: before?.initial_task ?? 0 });
      continue;
    }
    if (before?.initial_task && before.active) {
      cycle.remaining -= 1;
      if (isFsrsReviewItemNode(snapshot.nodesById[id])) cycle.reviewRemaining -= 1;
    }
    if (!before && !active) continue;
    const orderKey = id === current && nextReading
      ? (!active && rows.get(nextReading)?.order_key) || allocateCycleKey(cycle)
      : active ? allocateCycleKey(cycle) : before!.order_key;
    changes.set(before, { node_id: id, order_key: orderKey,
      active: active ? 1 : 0, handled: id === current ? 1 : before?.handled ?? 0, cohort: id === current && args.readingAction === 'soon' ? 'soon' : 'none', initial_task: 0 });
  }
  const written = changes.rows();
  await db.writeRows(withCycleReadiness(written, deriveCycleReadiness(snapshot, written.map(row => row.node_id), args.now, settings)));
  // A deep dive card has usually no entry in today's list, and its grade is a first handling.
  const initial = currentRow ? currentRow.handled === 0 : source.dive?.phase === 'deep';
  const readTopic = source.dive?.phase === 'topics' ? args.readingAction === 'read' : initial && Boolean(args.readingAction);
  const elapsed = calculateReviewStepElapsedMs(source, args.now);
  const session = { ...(globalNavigation ?? source), cycle,
    readingElapsedMs: (source.readingElapsedMs ?? 0) + (args.readingAction ? elapsed : 0),
    reviewElapsedMs: (source.reviewElapsedMs ?? 0) + (args.grade ? elapsed : 0),
    readTopicCount: (source.readTopicCount ?? 0) + (readTopic ? 1 : 0),
    reviewedItemCount: (source.reviewedItemCount ?? 0) + (initial && args.grade ? 1 : 0),
    ...(args.grade ? { nextReviewDueAt: resolveEarliestReviewDueAt(source.nextReviewDueAt, snapshot.nodesById[current]?.review?.due) } : {}) };
  if (!globalNavigation) await advanceCycleNavigation(db, source, session, args, eligible, settings, mode);
  cycle.change = changes.change();
  return session;
}

async function advanceCycleNavigation(db: DailyFlowStore, source: DailyFlowSession, session: DailyFlowSession,
  args: DailyFlowCommitArgs, eligible: Set<string>, settings: DailyFlowSettings,
  mode: Parameters<typeof chooseCycleCurrent>[2]) {
  const nextReading = args.nextReadingNodeId;
  const preserveCurrent = args.readings?.length && !args.readingAction && !args.grade &&
    (!source.currentNodeId || await isCycleCurrentReady(db, session, mode, args.now, settings));
  if (nextReading) {
    session.currentNodeId = nextReading;
    session.currentItemStartedAt = args.now;
    session.isAnswerRevealed = false;
    session.continueNodeId = null;
    session.completedAt = null;
  } else if (!preserveCurrent && !applyPreparedNavigation(db, source, session, eligible, args.now)) {
    await chooseCycleCurrent(db, session, mode, args.now, settings);
  }
}

function applyPreparedNavigation(db: DailyFlowStore, source: DailyFlowSession, session: DailyFlowSession,
  eligible: Set<string>, now: string) {
  const prepared = db.preparedNavigation;
  const navigation = prepared?.valid() && prepared.source.currentNodeId === source.currentNodeId &&
    prepared.source.daily?.dayKey === source.daily?.dayKey &&
    prepared.source.candidateMembershipHash === source.candidateMembershipHash &&
    prepared.source.cycle?.scanAfter === source.cycle?.scanAfter &&
    prepared.source.cycle?.lapLimit === source.cycle?.lapLimit &&
    prepared.source.cycle?.timedResume?.key === source.cycle?.timedResume?.key &&
    prepared.source.cycle?.timedResume?.after === source.cycle?.timedResume?.after &&
    (prepared.next.currentNodeId || !eligible.has(source.currentNodeId!)) ? prepared.next : null;
  if (navigation?.cycle) {
    session.currentNodeId = navigation.currentNodeId;
    session.currentItemStartedAt = now;
    session.isAnswerRevealed = false;
    session.continueNodeId = null;
    copyCycleNavigation(session.cycle!, navigation.cycle);
    session.completedAt = navigation.currentNodeId ? null : session.cycle!.clearedAt;
    return true;
  }
  db.preparedNavigation = undefined;
  return false;
}
