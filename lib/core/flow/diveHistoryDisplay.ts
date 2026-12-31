import type { DailyFlowCommitArgs, DailyFlowSettings } from './dailyFlowContract.js';
import type { DailyFlowSession } from './dailyFlowSession.js';
import type { DailyFlowStore } from './dailyFlowStore.js';
import { rewindDiveCurrent, selectDiveCurrent } from './diveCycleFlow.js';
import { keepDiveCurrent } from './diveKeepCurrent.js';

/** The card a Dive shows after an undo or redo, shared by the library and the browser workspace. */
export async function showDiveAfterHistory(store: DailyFlowStore, args: DailyFlowCommitArgs,
  global: DailyFlowSession, settings: DailyFlowSettings, now = args.now) {
  const current = args.sourceSession?.dive;
  const prior = args.historyMode === 'undo' ? args.nextSession : args.historySourceSession;
  const before = prior?.dive;
  if (!current) return global;
  // A deep dive limit is only the length of its batch, which changes as batches follow one another.
  if (!before || current.id !== before.id || current.phase !== before.phase ||
    (before.phase !== 'deep' && current.limit !== before.limit)) {
    return selectDiveCurrent(store, global, rewindDiveCurrent(current, args.sourceSession?.currentNodeId), now, settings);
  }
  // Undo shows the card it undid. Redo keeps the card that the original action did not move past.
  const kept = args.historyMode === 'undo' || args.nextSession?.currentNodeId === prior?.currentNodeId
    ? prior?.currentNodeId : null;
  const shown = kept ? await keepDiveCurrent(store, global, before, kept, now, settings) : null;
  if (shown) return shown;
  const cursor = args.historyMode === 'undo' ? rewindDiveCurrent(before, prior?.currentNodeId) : before;
  return selectDiveCurrent(store, global, { ...cursor, stop: null }, now, settings);
}
