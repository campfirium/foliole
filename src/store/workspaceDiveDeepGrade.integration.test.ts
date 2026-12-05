// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let root = '';
vi.mock('../../electron/deviceAnchorStore.js', () => ({
  loadDesktopLibraryWriterBinding: (libraryPath: string) => ({ deviceAnchor: 'dive-deep-grade', libraryPath })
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
  return null;
} }));

import { closeDatabaseConnection, openDatabaseConnection } from '../../electron/database/connection';
import { commitDesktopDailyFlow, openDesktopDailyFlow } from '../../electron/database/dailyFlow';
import { createDive } from '../../electron/database/diveRepository';
import { saveDiveTarget } from '../../electron/database/diveTargetSettings';
import { initializeDatabase } from '../../electron/database/migrate';
import { upsertNodeSnapshot } from '../../electron/database/nodeMutations';
import { createLocalReviewSchedulerAdapter } from '../features/review/model/localReviewSchedulerAdapter';

import { createWorkspaceReviewActions } from './workspaceStoreReviewActions';
import { createQaNode, createSetStateHarness, createWorkspaceFixture } from './workspaceStoreReviewActions.test-support';

const now = '2026-10-26T08:00:00.000Z';
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-dive-deep-grade-'));
  initializeDatabase();
});
afterEach(async () => { closeDatabaseConnection(); await fs.rm(root, { recursive: true, force: true }); });

function setup() {
  const source = { ...createQaNode('source', now), kind: 'topic' as const, review: null, reveal: null };
  const coming = { ...createQaNode('coming', now), kind: 'item' as const, parentNodeId: 'source',
    review: { due: '2026-10-28T08:00:00.000Z', lastReviewAt: '2026-10-08T08:00:00.000Z', state: 2 as const,
      stability: 20, difficulty: 5, elapsedDays: 10, scheduledDays: 20, reps: 3, lapses: 0 } };
  for (const node of [source, coming]) upsertNodeSnapshot({ nodeId: node.id, title: node.title, kind: node.kind,
    parentNodeId: node.parentNodeId ?? null, content: node.content, reveal: node.reveal, review: node.review ?? null,
    isTitleManual: true, anchorLink: null, position: 0, createdAt: node.createdAt, updatedAt: node.updatedAt });
  // Node upserts leave review facts to their own writer, so seed the learned row directly.
  openDatabaseConnection().sqlite.prepare(`INSERT OR REPLACE INTO node_review
    (node_id,due,last_review_at,state,stability,difficulty,elapsed_days,scheduled_days,reps,lapses) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run('coming', coming.review.due, coming.review.lastReviewAt, 2, 20, 5, 10, 20, 3, 0);
  // The holding topic was read already, so the regular rounds start clear.
  openDatabaseConnection().sqlite.prepare(`INSERT OR REPLACE INTO node_reading
    (node_id,last_handled_at,next_at,priority,repetition_count) VALUES (?,?,?,?,?)`)
    .run('source', now, '2027-01-01T00:00:00.000Z', 5, 1);
  const dive = createDive(openDatabaseConnection().sqlite, 'Exam', ['source']);
  saveDiveTarget(dive.id, { targetDate: '2026-11-05', leadDays: 21 }, now);
  const harness = createSetStateHarness(createWorkspaceFixture([source, coming]));
  const actions = createWorkspaceReviewActions(harness.setState, harness.getState, createLocalReviewSchedulerAdapter());
  harness.setState(actions);
  return { ...harness, actions, scope: { id: dive.id, topicIds: ['source'] } };
}

it('writes the grade of a deep dive card that is not due yet', async () => {
  const app = setup();
  const open = (diveStep?: 'continue' | 'deep') => app.actions.startReviewSession(now,
    { dive: app.scope, ...(diveStep ? { diveStep } : {}) });
  await open();
  await open('continue');
  expect(app.getState().reviewSession.dive).toMatchObject({ phase: 'today', deepAvailable: true });
  await open('deep');
  expect(app.getState().reviewSession).toMatchObject({ currentNodeId: 'coming', dive: { phase: 'deep' } });

  app.actions.revealReviewAnswer();
  expect(await app.actions.gradeReviewCard(3, now)).toBe(true);

  expect(openDatabaseConnection().sqlite.prepare('SELECT node_id, grade, reviewed_at FROM review_log').all())
    .toEqual([{ node_id: 'coming', grade: 3, reviewed_at: now }]);
  expect(app.getState().reviewSession.currentNodeId).toBeNull();
});
