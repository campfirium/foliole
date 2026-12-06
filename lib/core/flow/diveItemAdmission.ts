import { deriveCycleReadiness, withCycleReadiness } from './cycleFlowReadiness.js';
import { allocateCycleKey } from './cycleFlowState.js';
import type { CycleRow } from './cycleFlowTypes.js';
import type { DailyFlowLearningSnapshot, DailyFlowSettings } from './dailyFlowContract.js';
import { differsFromStoredFlowWindow } from './dailyFlowDayWindow.js';
import { flowDay, fullDayCandidates } from './dailyFlowPlanning.js';
import type { CycleStored } from './dailyFlowStore.js';

/** Only a list already prepared for this day takes late entries; a later preparation includes them itself. */
export function takesLateEntries(stored: CycleStored, now: string, settings: DailyFlowSettings) {
  return stored.day_key === flowDay(now, settings) && !differsFromStoredFlowWindow(stored, settings);
}

/** What the tail of the day list gains from these new items, or null when none of them is due today. */
export function planDiveItemAdmission(stored: CycleStored, snapshot: DailyFlowLearningSnapshot,
  ids: readonly string[], now: string, settings: DailyFlowSettings) {
  const due = new Set(fullDayCandidates(snapshot, now, settings));
  const admitted = ids.filter(id => due.has(id)).sort();
  if (!admitted.length) return null;
  const cycle = { ...stored.session.cycle! };
  const rows: CycleRow[] = admitted.map(id => ({ node_id: id, order_key: allocateCycleKey(cycle),
    active: 1, cohort: 'none', initial_task: 0, handled: 0 }));
  // Only the tail moves: round boundaries and counts stay, so work in progress and undo are unaffected.
  return { rows: withCycleReadiness(rows, deriveCycleReadiness(snapshot, admitted, now, settings)),
    session: { ...stored.session, cycle } };
}
