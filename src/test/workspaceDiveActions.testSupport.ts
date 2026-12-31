import { createBetterSqliteDbPort } from '../../electron/database/betterSqliteDbPort';
import { closeDatabaseConnection, openDatabaseConnection, runWithDatabaseConnectionOwner } from '../../electron/database/connection';
import { openDesktopDailyFlow, refreshDesktopDailyFlowMembership } from '../../electron/database/dailyFlow';
import { createDive } from '../../electron/database/diveRepository';
import { upsertNodeSnapshot } from '../../electron/database/nodeMutations';
import { drainDirtyNodeSyncVersions } from '../../electron/database/nodeSyncVersionDrain';
import { loadWorkspaceSnapshot } from '../../electron/database/workspaceSnapshot';
import { createLocalReviewSchedulerAdapter } from '../features/review/model/localReviewSchedulerAdapter';
import { createApplicationHistory } from '../store/workspaceApplicationHistory';
import { projectApplicationWorkspaceHistory } from '../store/workspaceApplicationWorkspaceHistory';
import { createInitialWorkspaceState, useWorkspaceStore } from '../store/workspaceStore';
import { createWorkspaceReviewActions } from '../store/workspaceStoreReviewActions';
import { createQaNode } from '../store/workspaceStoreReviewActions.test-support';

export const now = '2026-10-26T08:00:00.000Z';
export const nextDay = '2026-10-27T08:00:00.000Z';
export const state = () => useWorkspaceStore.getState();
export const testAppPaths = (root: string) => ({ app_data_dir: root, app_cache_dir: `${root}/cache`,
  app_config_dir: `${root}/config`, app_log_dir: `${root}/logs` });

function addEntry(id: string, kind: 'topic' | 'item', parentNodeId: string | null) {
  const node = createQaNode(id, now);
  upsertNodeSnapshot({ nodeId: id, title: id, kind, parentNodeId, content: node.content,
    reveal: kind === 'item' ? node.reveal : null, review: null, isTitleManual: true, anchorLink: null, position: 0,
    createdAt: now, updatedAt: now });
}

const readingRow = (id: string, nextAt: string, repetitions: number) => openDatabaseConnection().sqlite
  .prepare('INSERT OR REPLACE INTO node_reading (node_id,last_handled_at,next_at,priority,repetition_count) VALUES (?,?,?,?,?)')
  .run(id, now, nextAt, 5, repetitions);

/** Opens a Dive of three entries in the real workspace store over a real library. */
export async function openDiveInWorkspace(kind: 'topic' | 'item', phase: 'initial' | 'topics' = 'initial') {
  const ids = ['one', 'two', 'three'];
  addEntry('outside', 'topic', null);
  if (kind === 'item') {
    addEntry('holder', 'topic', null);
    readingRow('holder', '2027-01-01T00:00:00.000Z', 1);
  }
  for (const id of ids) {
    addEntry(id, kind, kind === 'item' ? 'holder' : null);
    if (phase === 'topics') readingRow(id, '2026-11-20T00:00:00.000Z', 0);
  }
  const topicIds = kind === 'item' ? ['holder'] : ids;
  const scope = { id: createDive(openDatabaseConnection().sqlite, 'Dive', topicIds).id, topicIds };
  const clean = createInitialWorkspaceState();
  useWorkspaceStore.setState({ ...clean, ...loadWorkspaceSnapshot({ includeBody: true })!, isHydrated: true,
    ...createWorkspaceReviewActions(useWorkspaceStore.setState as never, state, createLocalReviewSchedulerAdapter()),
    appActionHistory: projectApplicationWorkspaceHistory(clean.appActionHistory, createApplicationHistory()) } as never);
  await state().startReviewSession(now);
  await state().startReviewSession(now, { dive: scope });
  for (let step = 0; step < 3 && state().reviewSession.dive?.phase !== phase; step += 1) {
    await state().startReviewSession(now, { dive: scope, diveStep: 'continue' });
  }
  return scope;
}

export async function closeLibrary() {
  await drainDirtyNodeSyncVersions();
  closeDatabaseConnection();
}

/** What the app does to the daily list in the background: the queue panel prepares it, and sync rebuilds it. */
export const listRefreshes = {
  panel: () => runWithDatabaseConnectionOwner(() => openDesktopDailyFlow({ now, mode: 'recommended', prepareOnly: true })),
  sync: () => runWithDatabaseConnectionOwner(() =>
    refreshDesktopDailyFlowMembership(createBetterSqliteDbPort(openDatabaseConnection().sqlite)))
};
