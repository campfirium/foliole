// @vitest-environment node
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { WorkspaceRefreshScope } from '../../lib/core/database/workspaceSnapshotRefresh.js';
import { saveAgentControlLearningImportPermission } from '../database/agentControlLearningImportPermission.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { drainDirtyNodeSyncVersions } from '../database/nodeSyncVersionDrain.js';
import { closeLibraries, root, startLibraries } from '../database/syncLibrary.testSupport.js';

import { closeAgentControlTestServer, startAgentControlTestServer } from './agentControlTestServer.js';

vi.mock('electron', () => ({ app: {}, nativeTheme: {} }));
vi.mock('../mirror/mirrorSyncScheduler.js', () => ({ scheduleMirrorSync: vi.fn() }));
vi.mock('../nativeAppearance.js', () => ({ applyNativeBaseColorMode: vi.fn() }));
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(root, 'cache'), app_config_dir: path.join(root, 'config'),
    app_data_dir: path.join(root, 'desktop'), app_log_dir: path.join(root, 'logs')
  })
}));

let scopes: WorkspaceRefreshScope[] = [];
let server: Awaited<ReturnType<typeof startAgentControlTestServer>>;

beforeEach(async () => {
  await startLibraries();
  initializeDatabase();
  scopes = [];
  server = await startAgentControlTestServer([], scope => { scopes.push(scope); });
});

afterEach(async () => {
  await closeAgentControlTestServer(server.server);
  await drainDirtyNodeSyncVersions();
  closeDatabaseConnection();
  await closeLibraries();
});

async function post(action: string, body: Record<string, unknown>) {
  const response = await fetch(`${server.endpoint}/agent-control/v1/materials/${action}`, {
    method: 'POST',
    headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  const payload = await response.json();
  expect({ status: response.status, payload }).toMatchObject({ status: 200 });
  return payload;
}

async function createTopic(title: string, parent_id: string | null, extra: Record<string, unknown> = {}) {
  return (await post('create', { content: `Body of ${title}`, kind: 'topic', parent_id, title, ...extra })).material.id as string;
}

/** A folder that already reads sequentially, as turning the option on in the app leaves it. */
async function createSequentialFolder() {
  const folder = (await post('create', { kind: 'folder', parent_id: null, title: 'Course' })).material.id as string;
  openDatabaseConnection().driver.execute('UPDATE nodes SET sequential_reading_enabled = 1 WHERE id = ?', [folder]);
  return folder;
}

function state(id: string) {
  return openDatabaseConnection().driver.queryOne<{ state: string }>(
    'SELECT state FROM node_reading WHERE node_id = ?', [id])?.state ?? null;
}

function lastReadingIds() {
  const scope = scopes.at(-1);
  return scope?.kind === 'nodes' ? [...scope.readingNodeIds ?? []].sort() : scope?.kind;
}

async function trashedRevision(id: string) {
  const { results } = await post('list-trash', {});
  return results.find((entry: { id: string }) => entry.id === id).updated_at as string;
}

it('locks a topic created behind the available one and keeps it locked after reopening', async () => {
  const folder = await createSequentialFolder();
  const first = await createTopic('01 First', folder);
  const second = await createTopic('02 Second', folder);
  expect([state(first), state(second)]).toEqual(['active', 'locked']);
  expect(lastReadingIds()).toEqual([second]);
  closeDatabaseConnection();
  expect([state(first), state(second)]).toEqual(['active', 'locked']);
});

it('hands the slot to a topic created ahead of the available one and names both in the refresh', async () => {
  const folder = await createSequentialFolder();
  const first = await createTopic('01 First', folder);
  const intro = await createTopic('00 Intro', folder);
  expect([state(intro), state(first)]).toEqual(['active', 'locked']);
  expect(lastReadingIds()).toEqual([first, intro].sort());
});

it('applies the lock to a create sent with a request ID and replays it unchanged', async () => {
  const folder = await createSequentialFolder();
  await createTopic('01 First', folder);
  const second = await createTopic('02 Second', folder, { request_id: 'create-second' });
  expect(state(second)).toBe('locked');
  expect(await createTopic('02 Second', folder, { request_id: 'create-second' })).toBe(second);
  expect(state(second)).toBe('locked');
});

it('keeps an imported reading schedule while the topic waits for its turn', async () => {
  saveAgentControlLearningImportPermission('true');
  const folder = await createSequentialFolder();
  await createTopic('01 First', folder);
  const second = await createTopic('02 Second', folder, { reading_schedule: {
    priority: 3, last_handled_at: '2026-10-01T00:00:00Z', next_at: '2026-11-01T00:00:00Z',
    interval_duration_ms: 2678400000, interval_growth_factor: 1.5, repetition_count: 4
  } });
  expect(openDatabaseConnection().driver.queryOne(
    'SELECT state, next_at, interval_duration_ms, repetition_count, priority FROM node_reading WHERE node_id = ?', [second]
  )).toEqual({ state: 'locked', next_at: '2026-11-01T00:00:00.000Z', interval_duration_ms: 2678400000,
    repetition_count: 4, priority: 3 });
});

it('releases the next topic on delete, takes the slot back on restore and names it in both refreshes', async () => {
  const folder = await createSequentialFolder();
  const first = await createTopic('01 First', folder);
  const second = await createTopic('02 Second', folder);
  await post('delete-soft', { id: first });
  expect(state(second)).toBe('active');
  expect(lastReadingIds()).toContain(second);
  await post('restore', { id: first, expected_updated_at: await trashedRevision(first) });
  expect([state(first), state(second)]).toEqual(['active', 'locked']);
  expect(lastReadingIds()).toContain(second);
});

it('writes no reading state for a topic outside Sequential Reading', async () => {
  const folder = (await post('create', { kind: 'folder', parent_id: null, title: 'Plain' })).material.id as string;
  const first = await createTopic('01 First', folder);
  const second = await createTopic('02 Second', folder);
  await post('delete-soft', { id: first });
  expect([state(first), state(second)]).toEqual([null, null]);
});
