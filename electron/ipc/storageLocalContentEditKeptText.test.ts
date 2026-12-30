// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let tempRoot = '';

vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: path.join(tempRoot, 'app-data'),
    app_cache_dir: path.join(tempRoot, 'cache'),
    app_config_dir: path.join(tempRoot, 'config'),
    app_log_dir: path.join(tempRoot, 'logs')
  })
}));
vi.mock('./workspaceContentChangedEvents.js', () => ({ notifyWorkspaceContentChanged: vi.fn() }));
vi.mock('../mirror/mirrorSyncScheduler.js', () => ({ scheduleMirrorSync: vi.fn() }));

import { retainLocalEditBase } from '../../lib/core/sync/nodeVersionLocalEditHold.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { drainDirtyNodeSyncVersions } from '../database/nodeSyncVersionDrain.js';
import { upsertVersionedNodeSnapshot } from '../database/nodeVersionedMutations.js';

import { handleLocalContentEditCommand } from './storageLocalContentEditCommand.js';

const CREATED_AT = '2026-07-25T04:30:00.000Z';
const EDITED_AT = '2026-07-25T04:32:00.000Z';
beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-edit-kept-text-'));
  await initializeDatabase();
});

afterEach(async () => {
  await drainDirtyNodeSyncVersions();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function topic(content: string, updatedAt: string) {
  return { anchorLink: null, content, createdAt: CREATED_AT, isTitleManual: true, kind: 'topic' as const,
    nodeId: 'topic', parentNodeId: null, position: 0, reveal: null, title: 'Topic', updatedAt };
}

const PREVIOUS = '## A\n\nSame.\n\n## B\n\nSame.';
const NEXT = '## B\n\nSame.\n\n## A\n\nSame.';
const KEPT = [{ from: 0, target: 13, to: 11 }, { from: 13, target: 0, to: 24 }];

function saveMarkedTopic() {
  upsertVersionedNodeSnapshot(topic(PREVIOUS, CREATED_AT));
  [PREVIOUS.indexOf('Same.'), PREVIOUS.lastIndexOf('Same.')].forEach((from, index) => upsertVersionedNodeSnapshot({
    ...topic('Same.', CREATED_AT), nodeId: `mark-${index}`, parentNodeId: 'topic', position: index,
    anchorLink: { id: `anchor-${index}`, kind: 'highlight', locator: { from, to: from + 5, originalText: 'Same.' } } }));
  const { sqlite } = openDatabaseConnection();
  return { base: String(sqlite.prepare("SELECT current_version_id FROM nodes WHERE id = 'topic'").pluck().get()), sqlite,
    starts: () => (sqlite.prepare("SELECT anchor_link FROM nodes WHERE parent_id = 'topic' ORDER BY id").pluck().all() as string[])
      .map(value => (JSON.parse(value) as { locator: { from: number } }).locator.from) };
}

it('keeps identical marked sentences with the section each was moved with, and back again', async () => {
  const { base, sqlite, starts } = saveMarkedTopic();
  await retainLocalEditBase(createBetterSqliteDbPort(sqlite), { holdId: 'editor', nodeId: 'topic', versionId: base });
  await handleLocalContentEditCommand({ parent: topic(NEXT, EDITED_AT), affectedAnchors: [],
    edit: { baseVersionId: base, keptText: KEPT, versionId: 'ver_move' } }, null);
  expect(starts()).toEqual([19, 6]);
  const back = KEPT.map(range => ({ from: range.target, target: range.from, to: range.target + range.to - range.from }))
    .sort((a, b) => a.from - b.from);
  await handleLocalContentEditCommand({ parent: topic(PREVIOUS, EDITED_AT), affectedAnchors: [],
    edit: { baseVersionId: 'ver_move', keptText: back, versionId: 'ver_back' } }, null);
  expect(starts()).toEqual([6, 19]);
});

it('rejects malformed ranges before writing', async () => {
  const { base, sqlite } = saveMarkedTopic();
  await expect((async () => handleLocalContentEditCommand({ parent: topic(NEXT, EDITED_AT), affectedAnchors: [],
    edit: { baseVersionId: base, keptText: [{ from: 3, target: 0, to: 1 }], versionId: 'ver_bad' } }, null))()).rejects.toThrow('kept_text_ranges_invalid');
  expect(sqlite.prepare("SELECT content FROM nodes WHERE id = 'topic'").pluck().get()).toBe(PREVIOUS);
});
