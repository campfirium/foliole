// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let root = '';
vi.mock('../../electron/deviceAnchorStore.js', () => ({
  loadDesktopLibraryWriterBinding: (libraryPath: string) => ({ deviceAnchor: 'daily-reading-next', libraryPath })
}));
vi.mock('../../electron/ipc/paths.js', () => ({ resolveAppPaths: () => ({ app_data_dir: root,
  app_cache_dir: path.join(root, 'cache'), app_config_dir: path.join(root, 'config'), app_log_dir: path.join(root, 'logs') }) }));
vi.mock('../shared/platform/runtimeInvoke', () => ({ getRuntimeInvoke: () => async (command: string, args: unknown) => {
  if (command === 'load_node_learning') {
    const { readWorkspaceNodeLearning } = await import('../../lib/core/database/workspaceNodeLearning');
    return readWorkspaceNodeLearning(openDatabaseConnection().driver, (args as { nodeIds: string[] }).nodeIds);
  }
  if (command === 'open_daily_flow') return openDesktopDailyFlow(args);
  if (command === 'commit_daily_flow') return commitDesktopDailyFlow(args);
  if (command === 'save_node_open_state') return null;
  throw new Error(`Unexpected command: ${command}`);
} }));

import { closeDatabaseConnection, openDatabaseConnection } from '../../electron/database/connection';
import { commitDesktopDailyFlow, openDesktopDailyFlow } from '../../electron/database/dailyFlow';
import { initializeDatabase } from '../../electron/database/migrate';
import { upsertNodeSnapshot } from '../../electron/database/nodeMutations';
import { saveNodeReadingState } from '../../electron/database/nodeReadingState';
import { loadWorkspaceSnapshot } from '../../electron/database/workspaceSnapshot';
import { createLocalReviewSchedulerAdapter } from '../features/review/model/localReviewSchedulerAdapter';
import { hydrateCurrentReviewSchedulerSettings, DEFAULT_REVIEW_SCHEDULER_SETTINGS } from '../features/settings/model/reviewSchedulerSettings';

import { createWorkspaceActionHistoryActions } from './workspaceActionHistory';
import { createWorkspaceReviewActions } from './workspaceStoreReviewActions';
import { createQaNode, createSetStateHarness, createWorkspaceFixture } from './workspaceStoreReviewActions.test-support';

const now = '2026-10-26T08:00:00.000Z';
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-daily-reading-next-'));
  initializeDatabase();
  hydrateCurrentReviewSchedulerSettings(DEFAULT_REVIEW_SCHEDULER_SETTINGS);
});
afterEach(async () => { vi.restoreAllMocks(); closeDatabaseConnection(); await fs.rm(root, { recursive: true, force: true }); });

async function setupTopics(count: number) {
  const nodes = Array.from({ length: count }, (_, i) => ({ ...createQaNode(`node-${i}`, now),
    kind: 'topic' as const, review: null, reveal: null }));
  for (const node of nodes) upsertNodeSnapshot({ nodeId: node.id, title: node.title, kind: node.kind,
    parentNodeId: null, content: node.content, reveal: node.reveal, review: null,
    isTitleManual: true, anchorLink: null, position: 0, createdAt: node.createdAt, updatedAt: node.updatedAt });
  const harness = createSetStateHarness(createWorkspaceFixture(nodes));
  const actions = createWorkspaceReviewActions(harness.setState, harness.getState, createLocalReviewSchedulerAdapter());
  const history = createWorkspaceActionHistoryActions(harness.setState, harness.getState);
  harness.setState({ ...actions, ...history });
  await actions.startReviewSession(now);
  return { ...harness, actions };
}

const locked = { intervalDurationMs: 60000, intervalGrowthFactor: 2, lastHandledAt: now,
  nextAt: now, priority: 10, readingPosition: 0, repetitionCount: 0, state: 'locked' as const };

/** A book whose second section is still locked, with one unrelated topic waiting behind it. */
async function setupBook() {
  const app = await setupTopics(3);
  const [first, other, second] = (openDatabaseConnection().sqlite
    .prepare('SELECT node_id FROM daily_flow_entries ORDER BY order_key').all() as { node_id: string }[])
    .map(row => row.node_id) as [string, string, string];
  const folder = { ...createQaNode('source', now), kind: 'folder' as const, reading: null, review: null,
    reveal: null, sequentialReadingEnabled: true, manualChildOrder: [first, second] };
  upsertNodeSnapshot({ nodeId: folder.id, title: folder.title, kind: 'folder', parentNodeId: null,
    content: '', reveal: null, review: null, reading: null, sequentialReadingEnabled: true,
    isTitleManual: true, anchorLink: null, position: 0, createdAt: now, updatedAt: now });
  openDatabaseConnection().sqlite.prepare('UPDATE nodes SET parent_id=? WHERE id IN (?,?)').run(folder.id, first, second);
  saveNodeReadingState({ nodeId: second, reading: locked, updatedAt: now });
  const nodes = app.getState().nodesById;
  app.setState({ nodeOrder: [...app.getState().nodeOrder, folder.id],
    nodesById: { ...nodes, source: folder,
      [first]: { ...nodes[first]!, parentNodeId: folder.id },
      [second]: { ...nodes[second]!, parentNodeId: folder.id, reading: locked } } });
  await app.actions.startReviewSession(now);
  expect(app.getState().reviewSession.currentNodeId).toBe(first);
  return { ...app, first, other, second };
}

it.each(['read', 'dismiss'] as const)('%s and continue opens the next section, and undo returns', async action => {
  const { actions, first, getState, second } = await setupBook();
  const run = action === 'read' ? actions.readReviewTopic : actions.dismissReviewTopic;

  expect(await run(now, { nextTopicId: second })).toBe(true);

  expect(getState().reviewSession.currentNodeId).toBe(second);
  expect(getState().activeNodeId).toBe(second);
  let saved = loadWorkspaceSnapshot()!.nodesById;
  expect(saved[first]!.reading!.state).toBe(action === 'read' ? 'active' : 'dismissed');
  expect(saved[second]!.reading!.state).toBe('active');

  getState().undoWorkspaceAction();
  await vi.waitFor(() => expect(getState().reviewSession.currentNodeId).toBe(first));
  saved = loadWorkspaceSnapshot()!.nodesById;
  expect(saved[second]!.reading!.state).toBe('locked');
});

it('leaves everything in place when the chosen section is no longer the next one', async () => {
  const { actions, first, getState, other, second } = await setupBook();
  expect(await actions.readReviewTopic(now, { nextTopicId: other })).toBe(false);
  expect(getState().reviewSession.currentNodeId).toBe(first);
  expect(loadWorkspaceSnapshot()!.nodesById[second]!.reading!.state).toBe('locked');
});

it('goes to other material after a plain dismiss', async () => {
  const { actions, getState, other } = await setupBook();
  expect(await actions.dismissReviewTopic(now)).toBe(true);
  expect(getState().reviewSession.currentNodeId).toBe(other);
});
