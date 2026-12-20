import type { DailyFlowSettings } from '../../lib/core/flow/dailyFlowContract';
import type { CycleStored } from '../../lib/core/flow/dailyFlowStore';
import { planDiveItemAdmission, takesLateEntries } from '../../lib/core/flow/diveItemAdmission';
import { getCurrentReviewSchedulerSettings } from '../features/settings/model/reviewSchedulerSettings';
import { createBrowserDailyFlowStore } from '../shared/platform/runtime/browserDailyFlowStore';
import { getDemoRuntimeNowIso } from '../shared/platform/runtime/demoRuntime';

import { runBrowserWorkspaceAction } from './workspaceBrowserActions';
import type { BrowserWorkspaceCandidate } from './workspaceBrowserCandidate';
import { openWorkspaceDailyFlow } from './workspaceDailyFlowSessionActions';
import { createReviewSessionModePreference, resolveReviewSessionModePreference } from './workspaceReviewSessionModePreference';
import type { WorkspaceState } from './workspaceStoreTypes';

type Store = Parameters<typeof runBrowserWorkspaceAction>[0];

/**
 * Demo only: makes one Item due now and opens the ordinary Flow on it, so a visitor need not wait for its day.
 * Resolves to false, with nothing changed, when Flow cannot show the Item.
 */
export async function openDemoReviewPreview(store: Store, nodeId: string, now = getDemoRuntimeNowIso()): Promise<boolean> {
  return runBrowserWorkspaceAction(store, async candidate => {
    if (candidate.get().nodesById[nodeId]?.kind !== 'item') return false;
    makeDueNow(candidate, nodeId, now);
    await placeInToday(candidate, nodeId, now);
    if (await openOn(candidate, nodeId, now)) return true;
    // That opening may only have prepared a new day's list, which takes the Item now.
    await placeInToday(candidate, nodeId, now);
    return openOn(candidate, nodeId, now);
  }, Boolean);
}

async function openOn(candidate: BrowserWorkspaceCandidate, nodeId: string, now: string) {
  const { reviewSession, reviewSessionMode, reviewSessionModeExpiresAt } = candidate.get();
  // Reading only never serves Items, so showing one leaves that mode.
  const preference = reviewSessionMode === 'reading-only' ? createReviewSessionModePreference('recommended', now)
    : resolveReviewSessionModePreference(reviewSessionMode, reviewSessionModeExpiresAt, now);
  return await openWorkspaceDailyFlow(candidate.set, candidate.get, { now, mode: preference.reviewSessionMode, preferredNodeId: nodeId,
    ...(reviewSession.dive ? { returnFromDive: true } : { seed: reviewSession }) }, preference) === nodeId;
}

function makeDueNow(candidate: BrowserWorkspaceCandidate, nodeId: string, now: string) {
  const { nodesById, browserDailyFlow: flow } = candidate.get();
  const review = nodesById[nodeId]?.review;
  if (!review || Date.parse(review.due) <= Date.parse(now)) return;
  const withDue = (nodes: WorkspaceState['nodesById']) => ({ ...nodes, [nodeId]: { ...nodes[nodeId]!, review: { ...review, due: now } } });
  candidate.set(state => ({ nodesById: withDue(state.nodesById) }));
  candidate.storageSet(state => ({ nodesById: withDue(state.nodesById) }));
  // Undoing the first grade rebuilds the schedule from this base, so it carries the same due time.
  const base = flow?.reviewBases[nodeId];
  if (flow && base) candidate.storageSet({ browserDailyFlow: { ...flow, reviewBases: { ...flow.reviewBases, [nodeId]: { ...base, due: now } } } });
}

/** Today's prepared list never takes new Items by itself. This puts the Item next and returns to the interrupted place after it. */
async function placeInToday(candidate: BrowserWorkspaceCandidate, nodeId: string, now: string) {
  const { newDayStartsAtHour, pushQueue } = getCurrentReviewSchedulerSettings();
  const settings: DailyFlowSettings = { newDayStartsAtHour, pushQueue };
  const store = createBrowserDailyFlowStore(candidate.storageGet, candidate.storageSet);
  const stored = await store.readState();
  if (!stored || !takesLateEntries(stored, now, settings)) return;
  const [listed] = await store.readRows([nodeId]);
  let { session } = stored;
  let key = listed?.order_key;
  if (!listed?.active) {
    const plan = planDiveItemAdmission(stored, await store.scopedLearningSnapshot([nodeId]), [nodeId], now, settings);
    if (!plan) return;
    await store.writeRows(plan.rows.map(row => ({ ...row, handled: listed?.handled ?? 0 })));
    session = plan.session;
    key = plan.rows[0]!.order_key;
  }
  candidate.storageSet(state => ({ browserDailyFlow: { ...state.browserDailyFlow!, state: pointAt({ ...stored, session }, nodeId, key!, now) } }));
}

function pointAt(stored: CycleStored, nodeId: string, key: number, now: string): CycleStored {
  const cycle = stored.session.cycle!;
  if (stored.session.currentNodeId === nodeId && cycle.scanAfter === key) return { ...stored, invalidated: 1 };
  const cursor = cycle.timedResume?.key === cycle.scanAfter ? cycle.timedResume.after
    : Math.max(0, cycle.scanAfter - (stored.session.currentNodeId ? 1 : 0));
  const session = { ...stored.session, currentNodeId: nodeId, currentItemStartedAt: now, completedAt: null, continueNodeId: null,
    cycle: { ...cycle, scanAfter: key, timedResume: { key, after: cursor } } };
  return { ...stored, session, session_json: JSON.stringify({ ...session, daily: undefined }), invalidated: 1 };
}
