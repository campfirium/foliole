import { readDiveTargetsFromPort } from '../database/diveTargets.js';
import { readNewItemLatestStudyDateFromPort } from '../database/newItemDiveCap.js';
import { resolveLearningDate } from '../nodes/diveTarget.js';
import type { DbPort } from '../sync/dbPort.js';

import type { DailyFlowSettings } from './dailyFlowContract.js';
import { createScopedDailyLearningReader } from './dailyFlowGrade.js';
import type { DailyFlowPersistence } from './dailyFlowService.js';
import { insertCycleRows, readDailyFlow } from './dailyFlowStorage.js';
import { planDiveItemAdmission, takesLateEntries } from './diveItemAdmission.js';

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
  if (!stored || !takesLateEntries(stored, now, settings)) return false;
  const ids = await filterEnabledDiveItems(db, unlisted, now, settings.newDayStartsAtHour);
  if (!ids.length) return false;
  const snapshot = await createScopedDailyLearningReader(db, persistence)(ids);
  const plan = planDiveItemAdmission(stored, snapshot, ids, now, settings);
  if (!plan) return false;
  await insertCycleRows(db, plan.rows);
  await db.run('UPDATE daily_flow_state SET session_json = ? WHERE id = 1',
    [JSON.stringify({ ...plan.session, daily: undefined })]);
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
  return ids;
}
