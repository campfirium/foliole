import type { DailyFlowSettings } from '../../../../lib/core/flow/dailyFlowContract';
import type { DailyFlowStore } from '../../../../lib/core/flow/dailyFlowStore';
import { planDiveItemAdmission, takesLateEntries } from '../../../../lib/core/flow/diveItemAdmission';
import { resolveLearningDate } from '../../../../lib/core/nodes/diveTarget';
import { resolveStateLatestStudyDate } from '../../../store/newItemReviewSlots';

import { emptyBrowserDailyFlow } from './browserDailyFlowState';
import type { BrowserFlowWorkspace } from './browserDailyFlowStore';

function unlistedDiveItems(state: BrowserFlowWorkspace, now: string, newDayStartsAtHour: number) {
  const targets = new Map(Object.entries(state.diveTargets ?? {}));
  if (!targets.size) return [];
  const listed = new Set(state.browserDailyFlow?.rows.map(row => row.node_id));
  const trashed = new Set(state.trashedNodeIds);
  const today = resolveLearningDate(new Date(now), newDayStartsAtHour);
  return state.nodeOrder.filter(id => {
    const node = state.nodesById[id];
    if (node?.kind !== 'item' || !node.review || node.review.lastReviewAt || listed.has(id) || trashed.has(id)) return false;
    const latest = resolveStateLatestStudyDate({ parentNodeId: node.parentNodeId, state, now, targets, newDayStartsAtHour });
    return latest !== null && latest <= today;
  });
}

/**
 * The browser counterpart of `admitNewDeepDiveItems`: a browser workspace keeps no record of changed nodes, so
 * every unreviewed item without an entry is considered.
 */
export async function admitBrowserDeepDiveItems(workspace: {
  get(): BrowserFlowWorkspace; set(patch: Partial<BrowserFlowWorkspace>): void;
}, store: DailyFlowStore, now: string, settings: DailyFlowSettings) {
  const ids = unlistedDiveItems(workspace.get(), now, settings.newDayStartsAtHour);
  if (!ids.length) return;
  const stored = await store.readState();
  if (!stored || !takesLateEntries(stored, now, settings)) return;
  const plan = planDiveItemAdmission(stored, await store.scopedLearningSnapshot(ids), ids, now, settings);
  if (!plan) return;
  await store.writeRows(plan.rows);
  const flow = workspace.get().browserDailyFlow ?? emptyBrowserDailyFlow();
  workspace.set({ browserDailyFlow: { ...flow, state: { ...stored, session: plan.session,
    session_json: JSON.stringify({ ...plan.session, daily: undefined }) } } });
}
