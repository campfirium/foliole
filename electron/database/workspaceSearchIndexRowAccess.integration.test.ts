// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appDataDir = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: appDataDir, app_cache_dir: path.join(appDataDir, 'cache'),
    app_config_dir: path.join(appDataDir, 'config'), app_log_dir: path.join(appDataDir, 'logs')
  })
}));

import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { deleteNodesPermanently } from '../../lib/core/database/nodePermanentDeleteMutations.js';
import { processClaimedInvalidationRows } from '../../lib/core/database/searchIndexInvalidations.js';
import { rebuildWorkspaceSearchIndexes } from '../../lib/core/database/workspaceSearchIndex.js';

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { waitForManagedSafetySnapshotSettlements } from './managedSafetySnapshots.js';
import { initializeDatabase } from './migrate.js';
import { insertPdfAttachment } from './workspaceSearchTestSupport.js';

beforeEach(async () => {
  appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-search-delete-scan-'));
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await waitForManagedSafetySnapshotSettlements();
  await fs.rm(appDataDir, { recursive: true, force: true });
});

function seedLibrary(size: number) {
  const { sqlite, driver } = openDatabaseConnection();
  const insert = sqlite.prepare(`INSERT INTO nodes (id, kind, title, content, created_at, updated_at)
    VALUES (?, 'topic', ?, ?, '2026-12-04', '2026-12-04')`);
  sqlite.transaction(() => {
    for (let index = 0; index < size; index++) insert.run(`note-${index}`, `Note ${index}`, `Body of note ${index}`);
  })();
  insertPdfAttachment({ nodeId: 'note-7', id: 'a'.repeat(64), originalName: 'Seven.pdf', status: 'ready' });
  sqlite.prepare('INSERT INTO pdf_page_text (attachment_id, page, text) VALUES (?, 1, ?)').run('a'.repeat(64), 'page marker');
  rebuildWorkspaceSearchIndexes(driver);
}

/** Every indexed row must stay addressable through its map, or a later delete would miss it. */
function expectRowMapsToMatchIndex() {
  const { driver } = openDatabaseConnection();
  for (const [index, map] of [['node_search', 'node_search_map'], ['pdf_search', 'pdf_page_map']]) {
    expect(driver.queryAll(`SELECT row_id, node_id FROM search.${map} ORDER BY row_id`))
      .toEqual(driver.queryAll(`SELECT rowid AS row_id, node_id FROM search.${index} ORDER BY rowid`));
  }
}

/** A virtual-table plan with an empty index string reads every row of the search index. */
function recordWholeIndexReads(driver: DatabaseDriver) {
  const { sqlite } = openDatabaseConnection();
  const scans: string[] = [];
  const observed: DatabaseDriver = {
    ...driver,
    execute(sql, params) {
      if (/\bsearch\.(?:node_search|pdf_search|pdf_page_map|node_search_map)\b/u.test(sql)) {
        const plan = sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...((params ?? []) as unknown[])) as
          Array<{ detail: string }>;
        if (plan.some((row) => /^SCAN (?:search\.)?(?:node_search|pdf_search) VIRTUAL TABLE INDEX 0:$/u.test(row.detail) ||
          /^SCAN (?:search\.)?pdf_page_map\b/u.test(row.detail))) scans.push(sql.replace(/\s+/gu, ' ').trim());
      }
      return driver.execute(sql, params);
    }
  };
  return { observed, scans };
}

it('updates the search index of one edited note without reading the whole index', () => {
  seedLibrary(200);
  const { sqlite, driver } = openDatabaseConnection();
  sqlite.prepare("UPDATE nodes SET content = 'Rewritten body' WHERE id = 'note-7'").run();
  const { observed, scans } = recordWholeIndexReads(driver);
  const execute = vi.spyOn(observed, 'execute');

  processClaimedInvalidationRows(observed, [{ id: 1, invalidation_type: 'node_workspace', target_id: 'note-7' }]);

  expect(execute).toHaveBeenCalled();
  expect(sqlite.prepare("SELECT node_id FROM search.node_search WHERE node_search MATCH 'Rewritten'").all())
    .toEqual([{ node_id: 'note-7' }]);
  expectRowMapsToMatchIndex();
  expect(scans).toEqual([]);
});

it('removes a permanently deleted note from the search index without reading the whole index', () => {
  seedLibrary(200);
  const { sqlite, driver } = openDatabaseConnection();
  const { observed, scans } = recordWholeIndexReads(driver);

  deleteNodesPermanently(observed, { nodeIds: ['note-7'] });

  expect(sqlite.prepare("SELECT count(*) AS count FROM search.node_search WHERE node_id = 'note-7'").get())
    .toEqual({ count: 0 });
  expect(sqlite.prepare('SELECT count(*) AS count FROM search.pdf_search').get()).toEqual({ count: 0 });
  expectRowMapsToMatchIndex();
  expect(scans).toEqual([]);
});
