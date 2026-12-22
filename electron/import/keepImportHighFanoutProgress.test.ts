// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-keep-import-high-fanout-tests';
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

import type { KeepImportProgressEvent } from './keepImportProgress.js';
import { runKeepImportRule } from './keepImportService.js';
import { createGenericKeepImportConfig } from './keepImportService.test-support.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-keep-import-high-fanout-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
  notifyManagedInboxUpdated.mockReset();
});

async function seedHighFanoutFixture(highlightCount: number) {
  const sourceDir = path.join(tempRoot, 'sources');
  const highlightDir = path.join(tempRoot, 'highlights');
  const highlights = Array.from({ length: highlightCount }, (_, index) => `Highlight passage ${index + 1}.`);
  await fs.mkdir(sourceDir, { recursive: true });
  await fs.mkdir(highlightDir, { recursive: true });
  await fs.writeFile(
    path.join(sourceDir, 'High Fanout.md'),
    ['# High Fanout', '', highlights.join(' ')].join('\n'),
    'utf8'
  );
  await fs.writeFile(
    path.join(highlightDir, 'High Fanout.md'),
    ['# High Fanout', '', '## Highlights', highlights.map((text) => `- ${text}`).join('\n\n')].join('\n'),
    'utf8'
  );
  return createGenericKeepImportConfig(sourceDir, 'draft-import-source-1', 'reference_only', highlightDir);
}

function expectHighFanoutProgress(progressEvents: KeepImportProgressEvent[]) {
  expect(progressEvents).toContainEqual(
    expect.objectContaining({
      currentSourcePath: 'High Fanout.md',
      phase: 'scanning',
      sourceProcessedCount: 0,
      sourceTotalCount: 1
    })
  );
  expect(progressEvents).toContainEqual(
    expect.objectContaining({
      currentSourcePath: 'High Fanout.md',
      phase: 'writing'
    })
  );
  expect(progressEvents).toContainEqual(
    expect.objectContaining({
      currentSourcePath: 'High Fanout.md',
      importWriteElapsedMs: expect.any(Number),
      phase: 'writing'
    })
  );
  expect(progressEvents).toContainEqual(
    expect.objectContaining({
      currentSourcePath: 'High Fanout.md',
      indexElapsedMs: expect.any(Number),
      indexProcessedCount: 0,
      indexTotalCount: 306,
      phase: 'indexing'
    })
  );
  expect(progressEvents).toContainEqual(
    expect.objectContaining({
      currentSourcePath: 'High Fanout.md',
      indexElapsedMs: expect.any(Number),
      indexFailedCount: 0,
      indexPendingCount: 0,
      indexProcessedCount: 306,
      indexTotalCount: 306,
      phase: 'indexing'
    })
  );
  expect(progressEvents.at(-1)).toEqual(
    expect.objectContaining({
      currentSourcePath: 'High Fanout.md',
      phase: 'source_completed',
      sourceProcessedCount: 1,
      sourceTotalCount: 1
    })
  );
}

it('publishes source, write and index progress for high fanout watched imports', { meta: { calibratedMs: 20000 } }, async () => {
  const config = await seedHighFanoutFixture(305);
  const progressEvents: KeepImportProgressEvent[] = [];

  let timerFired = false;
  const run = runKeepImportRule({
    ...config,
    onProgress: (event) => progressEvents.push(event)
  });
  await new Promise<void>((resolve) => {
    setTimeout(() => {
      timerFired = true;
      resolve();
    }, 0);
  });
  await run;

  const childCount = openDatabaseConnection().sqlite
    .prepare(
      `SELECT COUNT(*) AS count
       FROM nodes child
       JOIN import_sources source ON source.latest_node_id = child.parent_id
       WHERE source.source_name = 'High Fanout.md'`
    )
    .get() as { count: number };

  expect(timerFired).toBe(true);
  expect(childCount.count).toBe(305);
  expect(openDatabaseConnection().sqlite
    .prepare('SELECT COUNT(*) AS count FROM search_index_invalidations WHERE status != ?')
    .get('completed')).toEqual({ count: 0 });
  expectHighFanoutProgress(progressEvents);
});

it('marks the import degraded when search indexing fails after the write', async () => {
  const config = await seedHighFanoutFixture(2);
  const progressEvents: KeepImportProgressEvent[] = [];
  openDatabaseConnection().sqlite.exec('DROP TABLE node_search');

  await runKeepImportRule({
    ...config,
    onProgress: (event) => progressEvents.push(event)
  });

  expect(openDatabaseConnection().sqlite
    .prepare('SELECT result_status, degraded_reason FROM import_runs WHERE source_name = ?')
    .get('High Fanout.md')).toEqual({
      degraded_reason: 'Search index update failed after import.',
      result_status: 'degraded'
    });
  expect(progressEvents).toContainEqual(
    expect.objectContaining({
      indexFailedCount: 3,
      phase: 'indexing'
    })
  );
});
