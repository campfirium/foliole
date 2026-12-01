// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-review-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { initializeDatabase } from './migrate.js';
import { upsertNodeSnapshot } from './nodeMutations.js';
import { applyReviewGrade, resetNodeReviewState } from './reviewMutations.js';

let tempRoot = '';
const NODE_ID = 'node-qa-1';

const GRADE_INPUT = {
  nodeId: NODE_ID,
  grade: 3 as const,
  reviewedAt: '2026-03-06T00:00:00.000Z',
  schedulerVersion: 'ts-fsrs@4:short',
  cardBefore: {
    due: '2026-03-06T00:00:00.000Z',
    last_review: null,
    state: 0 as const,
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0
  },
  cardAfter: {
    due: '2026-03-10T00:00:00.000Z',
    last_review: '2026-03-06T00:00:00.000Z',
    state: 1 as const,
    stability: 2.5,
    difficulty: 3.1,
    elapsed_days: 1,
    scheduled_days: 4,
    reps: 1,
    lapses: 0
  }
};

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-review-mutation-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function seedQaNode() {
  upsertNodeSnapshot({
    nodeId: NODE_ID,
    parentNodeId: null,
    kind: 'item',
    title: 'QA 1',
    isTitleManual: true,
    content: 'Q',
    reveal: 'A',
    anchorLink: null,
    position: 0,
    createdAt: '2026-03-06T00:00:00.000Z',
    updatedAt: '2026-03-06T00:00:00.000Z'
  });
}

function selectReviewRow() {
  const connection = openDatabaseConnection();
  return connection.sqlite
    .prepare(
      `SELECT due, last_review_at, state, stability, difficulty, elapsed_days, scheduled_days, reps, lapses
       FROM node_review WHERE node_id = ?`
    )
    .get(NODE_ID) as Record<string, unknown>;
}

function selectReviewLogRow() {
  const connection = openDatabaseConnection();
  return connection.sqlite
    .prepare(
      `SELECT node_id, grade, scheduler_version, reviewed_at, kind, voids_op_id
       FROM review_log WHERE node_id = ? LIMIT 1`
    )
    .get(NODE_ID) as Record<string, unknown>;
}

function selectSyncObjectState() {
  const connection = openDatabaseConnection();
  return connection.sqlite
    .prepare(
      `SELECT object_type, object_id, last_modified_by_host_name, updated_at, deleted_at, sync_dirty
       FROM sync_object_state WHERE object_type = 'node_review' AND object_id = ?`
    )
    .get(NODE_ID) as Record<string, unknown> | undefined;
}

function selectReviewChangeLogRow() {
  const connection = openDatabaseConnection();
  return connection.sqlite
    .prepare(
      `SELECT COUNT(*) AS count
       FROM sync_change_log WHERE object_type = 'node_review' AND object_id = ?`
    )
    .get(NODE_ID) as { count: number };
}

it('writes node_review and review_log in one grading mutation', () => {
  seedQaNode();
  applyReviewGrade(GRADE_INPUT);
  const reviewRow = selectReviewRow();
  const logRow = selectReviewLogRow();

  expect(reviewRow).toMatchObject({
    due: '2026-03-10T00:00:00.000Z',
    last_review_at: '2026-03-06T00:00:00.000Z',
    state: 2,
    stability: 3.9221,
    difficulty: 3.53072398,
    elapsed_days: 0,
    scheduled_days: 4,
    reps: 1,
    lapses: 0
  });
  expect(logRow).toMatchObject({
    node_id: NODE_ID,
    grade: 3,
    kind: 'review', voids_op_id: null, scheduler_version: expect.stringContaining('|dr=0.90|'),
    reviewed_at: '2026-03-06T00:00:00.000Z',

  });
});

it('records the retention scheduling uses even when the caller still holds an older one', () => {
  seedQaNode();
  openDatabaseConnection().driver.execute(`INSERT INTO setting_records
    (scope, platform, form_factor, host_name, key, value_json, content_hash, updated_at)
    VALUES ('user_space', 'ios', 'phone', '*', 'review_scheduler_settings', '{"desiredRetention":0.8}', 'phone', ?)`,
  ['2026-03-05T00:00:00.000Z']);
  applyReviewGrade({ ...GRADE_INPUT, opId: 'stale-caller' });
  applyReviewGrade({ ...GRADE_INPUT, opId: 'stale-caller', schedulerVersion: 'retried' });

  expect(selectReviewLogRow()).toMatchObject({ scheduler_version: expect.stringContaining('|dr=0.80|') });
});

it('keeps grading local state out of the sync queue', () => {
  seedQaNode();
  applyReviewGrade(GRADE_INPUT);

  const state = selectSyncObjectState();
  const change = selectReviewChangeLogRow();

  expect(state).toBeUndefined();
  expect(change.count).toBe(0);
});

it('resets local review state without creating a sync tombstone', () => {
  seedQaNode();
  applyReviewGrade(GRADE_INPUT);
  resetNodeReviewState(NODE_ID);

  const state = selectSyncObjectState();

  expect(selectReviewRow()).toBeUndefined();
  expect(state).toBeUndefined();
  expect(selectReviewChangeLogRow().count).toBe(0);
});
