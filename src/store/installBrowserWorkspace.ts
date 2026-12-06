import { hashTextBody } from '../../lib/core/database/textBodyHash';
import { getCurrentReviewSchedulerSettings } from '../features/settings/model/reviewSchedulerSettings';
import { installBrowserDiveRepository } from '../shared/platform/desktop/diveRepository';
import { hydrateDiveTargets, installBrowserDiveTargets } from '../shared/platform/desktop/diveTargetStore';
import { createBrowserDailyFlowRuntime } from '../shared/platform/runtime/browserDailyFlowRuntime';
import { emptyBrowserDailyFlow } from '../shared/platform/runtime/browserDailyFlowState';
import { captureBrowserReviewBases } from '../shared/platform/runtime/browserReviewProjection';
import { installBrowserDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowBrowserRuntime';

import { browserWorkspaceTransaction, createBrowserWorkspaceActions } from './workspaceBrowserActions';
import { installWorkspaceBrowserCommit } from './workspaceBrowserCommit';
import { createBrowserDiveRepository } from './workspaceBrowserDiveRepository';
import { BROWSER_WORKSPACE_VERSION, readBrowserWorkspaceEnvelope } from './workspaceBrowserEnvelope';
import { upgradeBrowserFsrs7 } from './workspaceBrowserFsrs7';
import { partializeWorkspaceState } from './workspaceStorePersistConfig';
import type { WorkspacePersistedState, WorkspaceState } from './workspaceStoreTypes';

type Store = { getState(): WorkspaceState; setState(patch: Partial<WorkspaceState>): void };
const KEY = 'foliole-workspace-v1';

export function installBrowserWorkspace(store: Store, storage: Storage, initial?: WorkspacePersistedState,
  transform: (state: WorkspacePersistedState) => WorkspacePersistedState = state => state) {
  const raw = storage.getItem(KEY);
  const envelope = raw ? readBrowserWorkspaceEnvelope(raw) : initial ? { state: initial, version: BROWSER_WORKSPACE_VERSION } : null;
  if (!envelope) throw new Error('browser_workspace_missing');
  replaceBrowserWorkspace(store, storage, transform(envelope.state));
}

export function replaceBrowserWorkspace(store: Store, storage: Storage, incoming: WorkspacePersistedState & Partial<WorkspaceState>) {
  const normalized = upgradeBrowserFsrs7(incoming);
  let expectedHash = hashTextBody(storage.getItem(KEY) ?? '');
  const save = (state: WorkspaceState) => {
    const raw = JSON.stringify({ version: BROWSER_WORKSPACE_VERSION,
      state: { ...partializeWorkspaceState(state), reviewSession: state.reviewSession, browserDailyFlow: state.browserDailyFlow,
        appActionHistory: state.appActionHistory } });
    const currentRaw = storage.getItem(KEY) ?? '';
    const currentHash = hashTextBody(currentRaw);
    if (currentHash !== expectedHash) throw new Error('browser_workspace_changed');
    if (raw === currentRaw) return;
    const nextHash = hashTextBody(raw);
    storage.setItem(KEY, raw);
    expectedHash = nextHash;
  };
  installBrowserDailyFlowRuntime(null);
  installWorkspaceBrowserCommit({ save });
  store.setState({ ...normalized, browserDailyFlow: captureBrowserReviewBases(normalized.browserDailyFlow ?? emptyBrowserDailyFlow(), normalized.nodesById),
    diveTargets: normalized.diveTargets ?? {}, libraryScope: 'browser-workspace', isHydrated: true, workspaceHydrationError: null });
  installBrowserDiveRepository(createBrowserDiveRepository(store));
  installBrowserDiveTargets(() => store.getState().diveTargets ?? {});
  void hydrateDiveTargets('browser-workspace');
  installBrowserDailyFlowRuntime(createBrowserDailyFlowRuntime({
    transaction: (nodes, action) => browserWorkspaceTransaction(store, nodes, action),
    settings: () => {
      const settings = getCurrentReviewSchedulerSettings();
      return { scope: 'browser-workspace', newDayStartsAtHour: settings.newDayStartsAtHour, pushQueue: settings.pushQueue };
    }
  }));
  store.setState(createBrowserWorkspaceActions(store));
  if (normalized !== incoming) save(store.getState());
}
