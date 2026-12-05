import { readDiveTargetsFromPort } from '../database/diveTargets.js';
import { readNewItemLatestStudyDateFromPort } from '../database/newItemDiveCap.js';
import { resolveLearningDate } from '../nodes/diveTarget.js';
import type { DbPort } from '../sync/dbPort.js';

import { deriveCycleReadiness, withCycleReadiness } from './cycleFlowReadiness.js';
import { allocateCycleKey } from './cycleFlowState.js';
import type { CycleRow } from './cycleFlowTypes.js';
import type { DailyFlowSettings } from './dailyFlowContract.js';
import { differsFromStoredFlowWindow } from './dailyFlowDayWindow.js';
import { createScopedDailyLearningReader } from './dailyFlowGrade.js';
import { flowDay, fullDayCandidates } from './dailyFlowPlanning.js';
import type { DailyFlowPersistence } from './dailyFlowService.js';
import { insertCycleRows, readDailyFlow } from './dailyFlowStorage.js';

// Starts at the changed nodes this device recorded, never at the library.
const UNLISTED_NEW_ITEMS_SQL = `SELECT n.id, n.parent_id FROM daily_flow_dirty_nodes d
  CROSS JOIN nodes n ON n.id = d.node_id CROSS JOIN node_review r ON r.node_id = n.id
  WHERE n.kind = 'item' AND +n.deleted_at IS NULL AND r.last_review_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM daily_flow_entries e WHERE e.node_id = n.id)`;

type NewItemRow = { id: string; parent_id: string | null };

/**
 * Appends items of an enabled deep dive that are due today to the current day list. Nothing else lists an item
 * created on this device before the next rebuild. Runs before reconciliation settles the changed nodes.
 */
export async function admitNewDeepDiveItems(db: DbPort, now: string, settings: DailyFlowSettings,
  persistence: DailyFlowPersistence): Promise<boolean> {
  const unlisted = await db.query<NewItemRow>(UNLISTED_NEW_ITEMS_SQL);
  if (!unlisted.length || !(await readDiveTargetsFromPort(db)).size) return false;
  const stored = await readDailyFlow(db);
  if (!stored || stored.day_key !== flowDay(now, settings) || differsFromStoredFlowWindow(stored, settings)) return false;
  const ids = await filterEnabledDiveItems(db, unlisted, now, settings.newDayStartsAtHour);
  if (!ids.length) return false;
  const snapshot = await createScopedDailyLearningReader(db, persistence)(ids);
  const due = new Set(fullDayCandidates(snapshot, now, settings));
  const admitted = ids.filter(id => due.has(id));
  if (!admitted.length) return false;
  const cycle = { ...stored.session.cycle! };
  const rows: CycleRow[] = admitted.map(id => ({ node_id: id, order_key: allocateCycleKey(cycle),
    active: 1, cohort: 'none', initial_task: 0, handled: 0 }));
  await insertCycleRows(db, withCycleReadiness(rows, deriveCycleReadiness(snapshot, admitted, now, settings)));
  // Only the tail moves: round boundaries and counts stay, so work in progress and undo are unaffected.
  await db.run('UPDATE daily_flow_state SET session_json = ? WHERE id = 1',
    [JSON.stringify({ ...stored.session, daily: undefined, cycle })]);
  return true;
}

async function filterEnabledDiveItems(db: DbPort, items: NewItemRow[], now: string, newDayStartsAtHour: number) {
  const today = resolveLearningDate(new Date(now), newDayStartsAtHour);
  const byParent = new Map<string | null, boolean>();
  const ids: string[] = [];
  for (const item of items) {
    let enabled = byParent.get(item.parent_id);
    if (enabled === undefined) {
      const latest = await readNewItemLatestStudyDateFromPort(db, { parentNodeId: item.parent_id, now, newDayStartsAtHour });
      enabled = latest !== null && latest <= today;
      byParent.set(item.parent_id, enabled);
    }
    if (enabled) ids.push(item.id);
  }
  return ids.sort();
}
