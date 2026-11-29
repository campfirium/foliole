// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ root: '', failRefresh: false, notified: [] as string[][], candidates: (): string[] => [] }));
vi.mock('electron', () => ({ dialog: {} }));
vi.mock('../deviceAnchorStore.js', () => ({
  loadDesktopLibraryWriterBinding: (libraryPath: string) => ({ deviceAnchor: 'merge-flow', libraryPath })
}));
vi.mock('./paths.js', () => ({ resolveAppPaths: () => ({ app_data_dir: host.root,
  app_cache_dir: path.join(host.root, 'cache'), app_config_dir: path.join(host.root, 'config'),
  app_log_dir: path.join(host.root, 'logs') }) }));
// Records what the Flow already holds at the moment the window is told to read again.
vi.mock('./workspaceContentChangedEvents.js', () => ({
  notifyWorkspaceContentChanged: () => { host.notified.push(host.candidates()); }
}));
vi.mock('../database/dailyFlow.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../database/dailyFlow.js')>();
  return { ...actual, refreshDesktopDailyFlowMembership: (...args: Parameters<typeof actual.refreshDesktopDailyFlowMembership>) => {
    if (!host.failRefresh) return actual.refreshDesktopDailyFlowMembership(...args);
    host.failRefresh = false;
    return Promise.reject(new Error('refresh failed'));
  } };
});

import { INSERT_REVIEW_EVENT_SQL } from '../../lib/core/database/reviewLogRecord.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { clearAttachmentLibraryPathSnapshot, publishAttachmentLibraryPathSnapshot } from '../attachments/attachmentLibraryPathSnapshot.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { openDesktopDailyFlow } from '../database/dailyFlow.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertNodeSnapshot } from '../database/nodeMutations.js';

import { handleLibraryMergeCommand } from './libraryMergeCommands.js';

const longAgo = '2020-01-01T00:00:00.000Z';
const later = '2099-01-01T00:00:00.000Z';

host.candidates = () => (openDatabaseConnection().sqlite
  .prepare('SELECT node_id FROM daily_flow_entries WHERE active = 1 ORDER BY node_id').all() as { node_id: string }[])
  .map(row => row.node_id);

beforeEach(async () => {
  host.root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-merge-flow-'));
  host.notified = [];
  host.failRefresh = false;
  initializeDatabase();
  publishAttachmentLibraryPathSnapshot({ assetsDir: path.join(host.root, 'assets'), libraryScope: host.root });
  openDatabaseConnection().sqlite.prepare('DELETE FROM nodes').run();
});
afterEach(async () => {
  closeDatabaseConnection();
  clearAttachmentLibraryPathSnapshot();
  await fs.rm(host.root, { recursive: true, force: true });
});

/** A review card that is not due here yet. */
function seedCard(id: string) {
  upsertNodeSnapshot({ nodeId: id, parentNodeId: null, kind: 'item', title: id, isTitleManual: true, content: 'Question',
    reveal: 'Answer', anchorLink: null, position: null, createdAt: longAgo, updatedAt: longAgo,
    review: { due: later, lastReviewAt: null, state: 0, stability: 0, difficulty: 0, elapsedDays: 0,
      scheduledDays: 0, reps: 0, lapses: 0 } });
}

const openFlow = () => openDesktopDailyFlow({ now: new Date().toISOString(), mode: 'recommended' });

/** A copy of this library in which another device reviewed the card long ago, so it is due after the merge. */
async function sourceWithReview(cardId: string, extraCardId?: string) {
  const file = path.join(host.root, `${cardId}-source.db`);
  await openDatabaseConnection().sqlite.backup(file);
  const source = new Database(file);
  source.prepare(INSERT_REVIEW_EVENT_SQL).run(['op-1', 'op-1', 'Phone', cardId, 3, 'fsrs-6', longAgo, 'review', null]);
  if (extraCardId) {
    source.exec(`CREATE TEMP TABLE added AS SELECT * FROM nodes WHERE id = '${cardId}';
      UPDATE added SET id = '${extraCardId}', title = '${extraCardId}';
      INSERT INTO nodes SELECT * FROM added;`);
    source.prepare(INSERT_REVIEW_EVENT_SQL).run(['op-2', 'op-2', 'Phone', extraCardId, 3, 'fsrs-6', longAgo, 'review', null]);
  }
  source.close();
  return file;
}

const merge = (sourcePath: string) => handleLibraryMergeCommand(NATIVE_COMMANDS.mergeLibrary,
  { sourcePath, attachmentsDirectory: null, folderTitle: 'Merged' }, null);

it('puts merged reviews and notes that are due into the empty Flow of today before the window reads again', async () => {
  seedCard('card');
  await openFlow();
  expect(host.candidates()).toEqual([]);
  const source = await sourceWithReview('card', 'added-card');

  await expect(merge(source)).resolves.toMatchObject({ added: 1, reviewsAdded: 2 });

  expect(host.notified).toEqual([['added-card', 'card']]);
  await expect(merge(source)).resolves.toMatchObject({ added: 0, reviewsAdded: 0 });
  expect(host.candidates()).toEqual(['added-card', 'card']);
  expect(host.notified).toHaveLength(1);
});

it('keeps the shown and the handled entries when only a review record arrives', async () => {
  seedCard('card');
  for (const id of ['done', 'shown']) {
    upsertNodeSnapshot({ nodeId: id, parentNodeId: null, kind: 'topic', title: id, isTitleManual: true, content: 'Body',
      reveal: null, anchorLink: null, position: null, createdAt: longAgo, updatedAt: longAgo });
  }
  const shown = (await openFlow()).session.currentNodeId!;
  const done = shown === 'shown' ? 'done' : 'shown';
  openDatabaseConnection().sqlite.prepare('UPDATE daily_flow_entries SET active = 0, handled = 1 WHERE node_id = ?').run(done);

  await expect(merge(await sourceWithReview('card'))).resolves.toMatchObject({ added: 0, reviewsAdded: 1 });

  expect(host.candidates()).toContain('card');
  expect(host.candidates()).toContain(shown);
  expect((await openFlow()).session.currentNodeId).toBe(shown);
  expect(openDatabaseConnection().sqlite.prepare('SELECT handled FROM daily_flow_entries WHERE node_id = ?').get(done))
    .toEqual({ handled: 1 });
});

it('keeps the merge when the Flow refresh fails and refreshes when the same source is merged again', async () => {
  seedCard('card');
  await openFlow();
  const source = await sourceWithReview('card');
  host.failRefresh = true;

  await expect(merge(source)).resolves.toMatchObject({ reviewsAdded: 1 });
  expect(host.candidates()).toEqual([]);

  await expect(merge(source)).resolves.toMatchObject({ added: 0, reviewsAdded: 0 });
  expect(host.candidates()).toEqual(['card']);
  expect(host.notified).toEqual([[], ['card']]);
});

it('leaves a library without a Flow of today to build it on the next open', async () => {
  seedCard('card');

  await merge(await sourceWithReview('card'));

  expect(openDatabaseConnection().sqlite.prepare('SELECT * FROM daily_flow_state').all()).toEqual([]);
});
