// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
let mockedAppDataDir = '/tmp/foliole-keep-import-tests';
const { notifyManagedInboxUpdated } = vi.hoisted(() => ({
  notifyManagedInboxUpdated: vi.fn()
}));

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

vi.mock('./managedInboxEvents.js', () => ({
  notifyManagedInboxUpdated
}));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { softDeleteNodes } from '../database/nodeMutations.js';

import { previewKeepImportRule, runKeepImportRule } from './keepImportService.js';
import { createGenericKeepImportConfig, seedGenericSplitSidecarFixture } from './keepImportService.test-support.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-keep-import-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
  notifyManagedInboxUpdated.mockReset();
});

it('blocks automatic keep-import recreation after the previous node was deleted', async () => {
  const sourceDir = path.join(tempRoot, 'sources');
  await fs.mkdir(sourceDir, { recursive: true });
  const filePath = path.join(sourceDir, 'entry.md');

  await fs.writeFile(filePath, '# First import\nBody\n', 'utf8');
  await runKeepImportRule(createGenericKeepImportConfig(sourceDir, 'draft-import-source-101'));

  const connection = openDatabaseConnection();
  const importedNode = connection.sqlite
    .prepare(`SELECT latest_node_id FROM import_sources WHERE source_name = 'entry.md'`)
    .get() as { latest_node_id: string };

  softDeleteNodes({
    deletedAt: '2026-03-25T00:10:00.000Z',
    nodeIds: [importedNode.latest_node_id]
  });

  await fs.writeFile(filePath, '# Updated import\nBody changed\n', 'utf8');

  const preview = await previewKeepImportRule(createGenericKeepImportConfig(sourceDir, 'draft-import-source-101'));
  expect(preview.entries).toEqual([
    expect.objectContaining({
      detail: 'This source was deleted in Foliole and will stay blocked until you import it again manually.',
      source_path: 'entry.md',
      status: 'blocked_deleted'
    })
  ]);

  await runKeepImportRule(createGenericKeepImportConfig(sourceDir, 'draft-import-source-101'));

  const nodeRows = connection.sqlite
    .prepare(`SELECT id, deleted_at FROM nodes WHERE id = ?`)
    .all(importedNode.latest_node_id) as Array<{ deleted_at: string | null; id: string }>;
  const keepItem = connection.sqlite
    .prepare(
      `SELECT has_source_update, last_status, last_node_id, local_node_state, source_state
       FROM keep_import_items
       WHERE rule_id = 'draft-import-source-101' AND source_path = 'entry.md'`
    )
    .get() as { has_source_update: number; last_node_id: string; last_status: string; local_node_state: string; source_state: string };

  expect(nodeRows).toHaveLength(1);
  expect(nodeRows[0]?.id).toBe(importedNode.latest_node_id);
  expect(nodeRows[0]?.deleted_at).toBe('2026-03-25T00:10:00.000Z');
  expect(keepItem).toEqual({
    has_source_update: 1,
    last_node_id: importedNode.latest_node_id,
    last_status: 'blocked_deleted',
    local_node_state: 'locally_deleted',
    source_state: 'present'
  });
});

it('coalesces concurrent keep import requests for the same rule', async () => {
  const { highlightDir, sourceDir } = await seedGenericSplitSidecarFixture(tempRoot);
  const config = createGenericKeepImportConfig(sourceDir, 'draft-import-source-102', 'reference_only', highlightDir);

  const [firstRun, secondRun] = await Promise.all([
    runKeepImportRule(config),
    runKeepImportRule(config)
  ]);

  const importRunRows = openDatabaseConnection().sqlite
    .prepare(
      `SELECT duplicate_semantic
       FROM import_runs
       WHERE source_name = 'entry.md'
       ORDER BY imported_at ASC`
    )
    .all() as Array<{ duplicate_semantic: string }>;

  expect(firstRun).toBe(secondRun);
  expect(importRunRows).toEqual([{ duplicate_semantic: 'new' }]);
});

it('treats sidecar highlight changes as a separate refresh trigger when the body file is unchanged', async () => {
  const { highlightDir, sourceDir } = await seedGenericSplitSidecarFixture(tempRoot);
  const config = createGenericKeepImportConfig(sourceDir, 'draft-import-source-102', 'reference_only', highlightDir);
  await runKeepImportRule(config);
  await fs.writeFile(path.join(highlightDir, 'entry.md'), '- matching highlight\n\n- Other body.', 'utf8');

  const preview = await previewKeepImportRule(config);

  expect(preview.entries).toEqual([
    expect.objectContaining({
      detail: 'Highlight file changed and will refresh highlight updates.',
      source_path: 'entry.md',
      status: 'updated'
    })
  ]);
});

it('retries a watched file that failed before creating a node without requiring a file edit', async () => {
  const sourceDir = path.join(tempRoot, 'sources');
  await fs.mkdir(sourceDir, { recursive: true });
  const filePath = path.join(sourceDir, 'entry.md');
  await fs.writeFile(filePath, '# Retry after failure\nBody\n', 'utf8');
  const stat = await fs.stat(filePath);
  const config = createGenericKeepImportConfig(sourceDir, 'draft-import-source-101');
  openDatabaseConnection().sqlite.prepare(
    `INSERT INTO keep_import_items (
       rule_id, source_path, source_mtime_ms, source_size_bytes,
       last_status, first_seen_at, last_seen_at, last_imported_at
     ) VALUES (?, ?, ?, ?, 'failed', ?, ?, ?)`
  ).run(config.ruleId, 'entry.md', stat.mtimeMs, stat.size,
    '2026-09-27T07:00:00.000Z', '2026-09-27T07:00:00.000Z', '2026-09-27T07:00:00.000Z');

  const preview = await previewKeepImportRule(config);
  expect(preview.entries).toEqual([expect.objectContaining({ source_path: 'entry.md', status: 'new' })]);
  await runKeepImportRule(config);
  const recovered = openDatabaseConnection().sqlite.prepare(
    `SELECT last_node_id, last_status FROM keep_import_items
     WHERE rule_id = ? AND source_path = 'entry.md'`
  ).get(config.ruleId) as { last_node_id: string | null; last_status: string };
  expect(recovered.last_node_id).toMatch(/^node-/);
  expect(recovered.last_status).toBe('imported');
});
