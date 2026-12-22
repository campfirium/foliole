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
const HIGHLIGHTS = 40;
const lines = Array.from({ length: HIGHLIGHTS }, (_, index) => `Sentence ${index} stays.`);

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-edit-anchor-cost-'));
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

it('saves an edit without versioning every moved highlight, then versions them in the background', async () => {
  const content = lines.join('\n');
  upsertVersionedNodeSnapshot(topic(content, CREATED_AT));
  lines.forEach((line, index) => {
    const from = content.indexOf(line);
    upsertVersionedNodeSnapshot({ ...topic(line, CREATED_AT), nodeId: `highlight-${index}`, parentNodeId: 'topic', position: index,
      anchorLink: { id: `anchor-${index}`, kind: 'highlight', locator: { from, to: from + line.length, originalText: line } } });
  });
  const { sqlite } = openDatabaseConnection();
  const count = (sql: string) => Number(sqlite.prepare(sql).pluck().get());
  const base = String(sqlite.prepare("SELECT current_version_id FROM nodes WHERE id = 'topic'").pluck().get());
  await retainLocalEditBase(createBetterSqliteDbPort(sqlite), { holdId: 'editor', nodeId: 'topic', versionId: base });
  const highlightVersions = () => sqlite.prepare("SELECT current_version_id FROM nodes WHERE parent_id = 'topic' ORDER BY id").pluck().all();
  const before = highlightVersions();
  const next = `New opening. ${content}`;

  await handleLocalContentEditCommand({ parent: topic(next, EDITED_AT), affectedAnchors: [],
    edit: { baseVersionId: base, versionId: 'ver_edit' } }, null);

  // The save itself wrote only the topic's version; every highlight already points at its moved text.
  expect(highlightVersions()).toEqual(before);
  expect(count("SELECT COUNT(*) FROM nodes WHERE parent_id = 'topic' AND sync_dirty = 1")).toBe(HIGHLIGHTS);
  const locators = sqlite.prepare("SELECT anchor_link FROM nodes WHERE parent_id = 'topic'").pluck().all() as string[];
  for (const value of locators) {
    const { from, to, originalText } = (JSON.parse(value) as { locator: { from: number; to: number; originalText: string } }).locator;
    expect(next.slice(from, to)).toBe(originalText);
  }

  await drainDirtyNodeSyncVersions();
  expect(count("SELECT COUNT(*) FROM nodes WHERE parent_id = 'topic' AND sync_dirty = 1")).toBe(0);
  expect(highlightVersions().filter((version) => before.includes(version))).toEqual([]);
});
