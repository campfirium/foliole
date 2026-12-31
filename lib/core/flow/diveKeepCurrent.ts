import type { DailyFlowCommitArgs, DailyFlowSettings } from './dailyFlowContract.js';
import type { DailyFlowSession, DiveFlowCursor } from './dailyFlowSession.js';
import type { DailyFlowStore } from './dailyFlowStore.js';
import { displayDiveSession, isDiveCurrentReady, selectDiveCurrent } from './diveCycleFlow.js';

/**
 * Points a Dive at the place its shown card now has in the shared list. Rebuilding the list after an undone dismiss,
 * for example, moves the card or leaves it outside the first round, and neither may block an action on it.
 */
export async function followDiveCurrent(db: DailyFlowStore, dive: DiveFlowCursor, nodeId: string): Promise<DiveFlowCursor | null> {
  // The deep and unread parts point into their own member list and do not follow the daily list.
  if (dive.phase === 'deep' || dive.phase === 'topics') return dive;
  const [row] = await db.readRows([nodeId]);
  if (!row?.active) return null;
  const inPlace = row.order_key === dive.position && (dive.phase !== 'initial' || Boolean(row.initial_task));
  return inPlace ? dive : { ...dive, position: row.order_key,
    timedResume: { key: row.order_key, after: dive.timedResume?.after ?? Math.max(0, dive.position - 1) } };
}

// Shows one card of the Dive again, even when another entry has become due or the card now sits elsewhere in the list.
export async function keepDiveCurrent(db: DailyFlowStore, global: DailyFlowSession, before: DiveFlowCursor,
  nodeId: string, now: string, settings: DailyFlowSettings) {
  const dive = await followDiveCurrent(db, before, nodeId);
  if (!dive) return null;
  const session = displayDiveSession(global, { ...dive, stop: null }, nodeId, now);
  const snapshot = await db.scopedLearningSnapshot([nodeId]);
  return await isDiveCurrentReady(db, session, snapshot, now, settings) ? session : null;
}

// Postponing a Topic is not an answer to the current card, which stays unless it was itself moved to a later time.
export async function showDiveAfterCommit(db: DailyFlowStore, global: DailyFlowSession, args: DailyFlowCommitArgs,
  settings: DailyFlowSettings) {
  const source = args.sourceSession!;
  const id = source.currentNodeId;
  const postponed = args.readings?.some(({ nodeId, after }) => nodeId === id &&
    Date.parse(after?.nextAt ?? args.now) > Date.parse(args.now));
  const kept = id && !args.grade && !args.readingAction && !postponed
    ? await keepDiveCurrent(db, global, source.dive!, id, args.now, settings) : null;
  return kept ? { ...kept, currentItemStartedAt: source.currentItemStartedAt ?? args.now, isAnswerRevealed: source.isAnswerRevealed }
    : selectDiveCurrent(db, global, source.dive!, args.now, settings);
}
