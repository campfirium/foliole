import { hasDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowRuntimeRepository';

import { openWorkspaceDailyFlow } from './workspaceDailyFlowSessionActions';
import { hasFlowDayChanged, isSameFlowActionTarget } from './workspaceFlowDay';
import type { WorkspaceState } from './workspaceStoreTypes';

type Set = (partial: Partial<WorkspaceState> | ((state: WorkspaceState) => Partial<WorkspaceState>)) => void;

export async function prepareWorkspaceFlowDay(set: Set, get: () => WorkspaceState, now: string) {
  const before = get();
  if (!hasDailyFlowRuntime()) return false;
  if (before.reviewSession.daily && !hasFlowDayChanged(before.reviewSession, now)) return true;
  const target = before.reviewSession.currentNodeId;
  const node = target ? before.nodesById[target] : undefined;
  const dive = before.reviewSession.dive;
  const opened = await openWorkspaceDailyFlow(set, get, dive
    ? { now, mode: dive.mode, dive: { id: dive.id, topicIds: dive.topicIds }, seed: before.reviewSession }
    : { now, mode: before.reviewSessionMode }, undefined, true);
  const current = get();
  return Boolean(opened && target && current.libraryScope === before.libraryScope &&
    current.reviewSessionMode === before.reviewSessionMode && current.reviewSession.currentNodeId === target &&
    isSameFlowActionTarget(node, current.nodesById[target]));
}

/** Postponing names its own Topic, so it only needs an open Flow to have reached the day it is saved in. */
export async function catchUpWorkspaceFlowDay(set: Set, get: () => WorkspaceState, now: string) {
  const { daily } = get().reviewSession;
  if (daily && hasDailyFlowRuntime() && hasFlowDayChanged(get().reviewSession, now)) await prepareWorkspaceFlowDay(set, get, now);
}
