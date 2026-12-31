import type { DailyFlowOpenArgs } from '../../lib/core/flow/dailyFlowContract';
import { dailyFlowOperationId } from '../../lib/core/flow/dailyFlowRetry';
import { compactFlowHistoryEntry } from '../../lib/core/flow/flowHistoryEntry';
import { nodeReadingSummary } from '../../lib/core/nodes/nodeLearningSummary';
import { hasShelvedAncestor } from '../../lib/core/review/queue/reviewQueuePlannerHelpers';
import type { ReviewSessionMode } from '../features/review/model/reviewSessionMode';
import { commitDailyFlowRuntime, hasDailyFlowRuntime, openDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowRuntimeRepository';
import { getDemoRuntimeNowIso } from '../shared/platform/runtime/demoRuntime';
import { logRuntimeError, logRuntimeWarning } from '../shared/platform/runtimeLogging';

import type { WorkspaceActionHistoryEntry } from './workspaceActionHistoryEntry';
import { publishWorkspaceApplicationPayloads } from './workspaceApplicationWorkspaceHistory';
import { hasWorkspaceBrowserCommit } from './workspaceBrowserCommit';
import { mergeDailyFlowReceiptNodes } from './workspaceDailyFlowReceipt';
import { loadFlowTargetDocument, withFlowTargetDocument } from './workspaceFlowTargetDocument';
import { isSameWorkspaceReviewSession } from './workspaceHistoryContext';
import { buildReviewActiveNodeContext } from './workspaceReviewBrowseRoot';
import { createReviewSessionModePreference } from './workspaceReviewSessionModePreference';
import { persistNodeOpened } from './workspaceStoreNodeOpenState';
import type { WorkspaceState } from './workspaceStoreTypes';

type Set = (partial: Partial<WorkspaceState> | ((state: WorkspaceState) => Partial<WorkspaceState>)) => void;

const openRequests = new WeakMap<() => WorkspaceState, object>();

export function openWorkspaceDailyFlow(set: Set, get: () => WorkspaceState,
  args: DailyFlowOpenArgs, preference?: { reviewSessionMode: ReviewSessionMode; reviewSessionModeExpiresAt: string | null }, onlyIfNewer = false): Promise<string | false> {
  const request = {};
  openRequests.set(get, request);
  const before = get();
  const source = before.reviewSession;
  return openDailyFlowRuntime(args, before.nodesById).then(async ({ session, nodes, learning, mode }) => {
    const superseded = () => openRequests.get(get) !== request || get().libraryScope !== before.libraryScope || get().reviewSession !== source;
    if (superseded()) return false;
    if (onlyIfNewer && !args.dive && !nodes && session.daily?.revision === source.daily?.revision && session.daily?.dayKey === source.daily?.dayKey && session.daily?.scope === source.daily?.scope) return source.currentNodeId ?? false;
    const switches = Boolean(session.currentNodeId && (!onlyIfNewer || session.currentNodeId !== source.currentNodeId));
    const target = switches ? await loadFlowTargetDocument(get().nodesById, session.currentNodeId) : null;
    if (superseded()) return false;
    set(state => ({ nodesById: withFlowTargetDocument(mergeDailyFlowReceiptNodes(state.nodesById, before.nodesById, nodes, learning), target),
      ...(switches ? buildReviewActiveNodeContext(state, session.currentNodeId) : {}),
      ...(onlyIfNewer ? { appActionHistory: reconcileRemovalHistory(state.appActionHistory, source, session) } : {}),
      reviewSession: { ...session, isAnswerRevealed: onlyIfNewer && session.currentNodeId === source.currentNodeId && source.isAnswerRevealed }, ...preference, ...(preference && session.daily && args.startup ? createReviewSessionModePreference(mode ?? args.mode, args.now) : {}) }));
    if (!onlyIfNewer && session.currentNodeId) void persistNodeOpened(set, session.currentNodeId, args.now);
    return session.currentNodeId ?? session.dive?.id ?? false;
  }).catch(error => {
    logRuntimeError('could not open daily Flow', { area: 'persistence', action: 'open_daily_flow',
      fallback: 'keep_previous_session', error });
    return false;
  });
}

export function continueWorkspaceDailyFlow(set: Set, get: () => WorkspaceState, now: string) {
  const state = get();
  const source = state.reviewSession;
  if (source.currentNodeId || !source.continueNodeId || !source.daily) return Promise.resolve(false);
  return commitDailyFlowRuntime({ opId: dailyFlowOperationId(source.daily, source.continueNodeId, 'continue-reading'),
    now, token: source.daily, navigation: 'continue-reading', expectedContinueNodeId: source.continueNodeId }, state.nodesById)
    .then(({ session, nodes, learning }) => {
      if (get().reviewSession !== state.reviewSession) return false;
      set(current => ({ nodesById: mergeDailyFlowReceiptNodes(current.nodesById, state.nodesById, nodes, learning),
        ...(session.currentNodeId ? buildReviewActiveNodeContext(current, session.currentNodeId) : {}), reviewSession: session }));
      if (session.currentNodeId) void persistNodeOpened(set, session.currentNodeId, now);
      return Boolean(session.currentNodeId);
    }).catch(async error => {
      if (get().reviewSession === source) await recoverWorkspaceDailyFlow(set, get, error, now);
      return false;
    });
}

export function installDailyFlowExternalRefresh(store: { getState(): WorkspaceState;
  setState: Set; subscribe(handler: (state: WorkspaceState, previous: WorkspaceState) => void): () => void }) {
  store.subscribe((state, previous) => {
    if (hasWorkspaceBrowserCommit() && !state.browserDailyFlow?.state?.invalidated) return;
    if (state.reviewSession.dive) {
      refreshStrandedDive(store, state, previous);
      return;
    }
    if (!hasDailyFlowRuntime() || !state.reviewSession.daily || (state.nodesById === previous.nodesById && !previous.appActionHistory.pendingAction) ||
      state.appActionHistory.applying || state.appActionHistory.pendingAction) return;
    const token = state.reviewSession.daily;
    const prior = previous.reviewSession.daily;
    if (!prior || token.scope !== prior.scope || token.dayKey !== prior.dayKey || token.revision !== prior.revision) return;
    void openWorkspaceDailyFlow(store.setState, store.getState, { now: getDemoRuntimeNowIso(),
      preserveCurrent: !hasWorkspaceBrowserCommit(), mode: state.reviewSessionMode, seed: state.reviewSession, preferredNodeId: state.reviewSession.currentNodeId }, undefined, true);
  });
}

function isStrandedDive(state: WorkspaceState) {
  const { currentNodeId: id, dive } = state.reviewSession;
  const node = id ? state.nodesById[id] : undefined;
  return Boolean(dive && id && !state.appActionHistory.applying && !state.appActionHistory.pendingAction &&
    (state.trashedNodeIds.includes(id) || nodeReadingSummary(node)?.state === 'dismissed' || (node && hasShelvedAncestor(node, state.nodesById))));
}

// A Dive keeps its cursor through ordinary changes and moves on only once its current card is settled out of
// learning: in Trash, dismissed or shelved, whether a menu, a redo or sync put it there.
function refreshStrandedDive(store: { getState(): WorkspaceState; setState: Set }, state: WorkspaceState, previous: WorkspaceState) {
  const session = state.reviewSession;
  if (!hasDailyFlowRuntime() || !isStrandedDive(state) ||
    (isStrandedDive(previous) && previous.reviewSession.currentNodeId === session.currentNodeId)) return;
  const { id, topicIds, mode } = session.dive!;
  void openWorkspaceDailyFlow(store.setState, store.getState, { now: getDemoRuntimeNowIso(), mode,
    dive: { id, topicIds }, seed: session }, undefined, true);
}

export async function recoverWorkspaceDailyFlow(set: Set, get: () => WorkspaceState, error: unknown, now: string) {
  const message = error instanceof Error ? error.message : String(error);
  const code = /daily_flow_(changed|learning_changed|ack_superseded)/.exec(message)?.[0];
  if (!code) return;
  const source = get().reviewSession;
  // Flow reopens silently after a rejected commit, so keep the reason visible in diagnostic reports.
  logRuntimeWarning('daily flow commit rejected', { action: 'commit_daily_flow', area: 'persistence', code,
    currentNodeId: source.currentNodeId ?? null });
  if (!source.daily) return;
  if (source.dive) {
    const { id, topicIds, mode } = source.dive;
    await openWorkspaceDailyFlow(set, get, { now, mode, dive: { id, topicIds }, seed: source });
    return;
  }
  await openWorkspaceDailyFlow(set, get, { now, mode: get().reviewSessionMode,
    preferredNodeId: source.currentNodeId, seed: source, refresh: true }, undefined, true);
}

const isMenuRemoval = (entry: WorkspaceActionHistoryEntry) =>
  entry.type === 'topic.shelve' || (entry.type === 'topic.dismiss' && Boolean(entry.standalone));

/** Replaying a menu dismiss or shelve restores an older Flow session, so its token has to be renewed before the next action. */
export async function renewFlowAfterRemovalReplay(set: Set, get: () => WorkspaceState, entry: WorkspaceActionHistoryEntry) {
  const { reviewSession: session, reviewSessionMode: mode } = get();
  if (!isMenuRemoval(entry) || !hasDailyFlowRuntime() || !session.daily || session.dive) return;
  await openWorkspaceDailyFlow(set, get, { now: getDemoRuntimeNowIso(), mode, seed: session,
    preferredNodeId: session.currentNodeId, preserveCurrent: !hasWorkspaceBrowserCommit() }, undefined, true);
}

// Metadata history records the reconciled service context, never a private successor guess.
function reconcileRemovalHistory(history: WorkspaceState['appActionHistory'], source: WorkspaceState['reviewSession'],
  session: WorkspaceState['reviewSession']) {
  const update = (entries: typeof history.undoStack, context: 'beforeContext' | 'afterContext') => {
    const entry = entries.at(-1);
    if (!entry || !('beforeContext' in entry) || !isMenuRemoval(entry) || !isSameWorkspaceReviewSession(entry[context].reviewSession, source)) return entries;
    return [...entries.slice(0, -1), { ...entry, [context]: { ...entry[context], reviewSession: session } }];
  };
  const undoStack = update(history.undoStack, 'afterContext');
  const redoStack = update(history.redoStack, 'beforeContext');
  if (undoStack === history.undoStack && redoStack === history.redoStack) return history;
  const reconciled = { ...history, undoStack: undoStack.map(compactFlowHistoryEntry), redoStack: redoStack.map(compactFlowHistoryEntry) };
  // The application history holds the entries that Undo reads; the stacks are only its projection.
  return history.application ? publishWorkspaceApplicationPayloads(history, reconciled) : reconciled;
}
