import type { ReviewSessionMode } from '../features/review/model/reviewSessionMode';
import { getDemoRuntimeNowIso } from '../shared/platform/runtime/demoRuntime';

import { openWorkspaceDailyFlow, continueWorkspaceDailyFlow } from './workspaceDailyFlowSessionActions';
import { createReviewSessionModePreference, resolveReviewSessionModePreference } from './workspaceReviewSessionModePreference';
import type { ReviewSessionStartOptions, ReviewSessionResumeOptions, WorkspaceState } from './workspaceStore';

type WorkspaceSet = (partial: Partial<WorkspaceState> | ((state: WorkspaceState) => Partial<WorkspaceState>)) => void;

function open(set: WorkspaceSet, get: () => WorkspaceState, now: string, options: ReviewSessionResumeOptions & ReviewSessionStartOptions) {
  const state = get();
  const preference = resolveReviewSessionModePreference(state.reviewSessionMode, state.reviewSessionModeExpiresAt, now);
  return openWorkspaceDailyFlow(set, get, { now, mode: options.dive ? state.reviewSession.dive?.mode ?? preference.reviewSessionMode : preference.reviewSessionMode,
    ...(options.diveStep || !state.reviewSession.dive ? { seed: state.reviewSession } : {}),
    ...(state.reviewSession.dive && !options.dive ? { returnFromDive: true } : {}),
    ...options, startup: !options.dive && !state.reviewSession.dive }, options.dive ? undefined : preference);
}

export function createStartReviewSessionAction(set: WorkspaceSet, defaultOptions: ReviewSessionStartOptions = {},
  get?: () => WorkspaceState): WorkspaceState['startReviewSession'] {
  return (now = getDemoRuntimeNowIso(), options = {}) => get
    ? open(set, get, now, { ...defaultOptions, ...options }).then(Boolean) : false;
}

export function createResumeReviewSessionAction(set: WorkspaceSet, get?: () => WorkspaceState): WorkspaceState['resumeReviewSession'] {
  return (now = getDemoRuntimeNowIso(), options = {}) => {
    if (!get) return false;
    const session = get().reviewSession;
    const dive = session.dive;
    return dive ? openWorkspaceDailyFlow(set, get, { now, mode: dive.mode,
      dive: { id: dive.id, topicIds: dive.topicIds }, seed: session }) : open(set, get, now, options);
  };
}

export function createContinueReviewSessionReadingAction(set: WorkspaceSet, get?: () => WorkspaceState): WorkspaceState['continueReviewSessionReading'] {
  return (now = getDemoRuntimeNowIso()) => get ? continueWorkspaceDailyFlow(set, get, now) : false;
}

export function createSetReviewSessionModeAction(set: WorkspaceSet, get?: () => WorkspaceState): WorkspaceState['setReviewSessionMode'] {
  return (mode: ReviewSessionMode, now = getDemoRuntimeNowIso()) => {
    if (!get) return;
    const state = get();
    const preference = createReviewSessionModePreference(mode, now);
    if (!state.reviewSession.daily) { set(preference); return; }
    const dive = state.reviewSession.dive;
    if (dive) return openWorkspaceDailyFlow(set, get, { now, mode, dive: { id: dive.id, topicIds: dive.topicIds } }).then(() => undefined);
    return openWorkspaceDailyFlow(set, get, { now, mode, seed: state.reviewSession, refresh: true }, preference).then(() => undefined);
  };
}
