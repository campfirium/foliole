// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let stateRoot = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(stateRoot, 'cache'),
    app_config_dir: path.join(stateRoot, 'config'),
    app_data_dir: stateRoot,
    app_log_dir: path.join(stateRoot, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { upsertKeepImportItemCache } from '../database/keepImportItemCache.js';
import { upsertKeepImportItem } from '../database/keepImportItems.js';
import { initializeDatabase } from '../database/migrate.js';
import { saveImportManagerSettings } from '../import/importManagerSettings.js';
import { restoreRemovedSource } from '../import/removedSourceRestore.js';

import { loadRemovedSourceDocument, loadRemovedSources } from './removedSourcesPayload.js';

const RULE = 'removed-payload-readwise';
const AT = '2026-12-12T00:00:00.000Z';
const BODY_MARK = 'Body sentence that must not ride along with the list.';
let root = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-removed-payload-'));
  stateRoot = path.join(root, 'state');
  initializeDatabase();
  const primaryPath = path.join(root, 'readwise', 'Full Document Contents', 'Articles');
  const highlightDir = path.join(root, 'readwise', 'Articles');
  await fs.mkdir(primaryPath, { recursive: true });
  await fs.mkdir(highlightDir, { recursive: true });
  await fs.writeFile(path.join(primaryPath, 'Plain.md'), `# Plain Title\n\n## Metadata\n- Author: Reader\n\n## Full Document\nFull text of this document is a PDF. ${BODY_MARK}`);
  saveImportManagerSettings({
    readwiseReaderConfig: { enabled: true, highlightsHeading: '## Highlights', importScope: 'highlights_only', validatedAt: AT },
    readwiseRootPath: path.join(root, 'readwise'),
    readwiseSources: [{ highlightMode: 'split', highlightPath: highlightDir, id: RULE, keepState: 'enabled', kind: 'articles', primaryPath }]
  });
  upsertKeepImportItem({
    firstSeenAt: AT, hasSourceUpdate: true, lastImportedAt: AT, lastNodeId: null, lastSeenAt: AT,
    lastStatus: 'blocked_deleted', localNodeState: 'locally_deleted', ruleId: RULE,
    sourceMtimeMs: 1, sourcePath: 'Plain.md', sourceSizeBytes: 1, sourceState: 'present'
  });
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(root, { recursive: true, force: true });
});

function readDocument() {
  return loadRemovedSourceDocument(RULE, 'Plain.md');
}

function cacheBody() {
  upsertKeepImportItemCache({
    content: BODY_MARK, contentPreview: 'Body sentence', refreshedAt: AT, ruleId: RULE,
    sourceMtimeMs: 1, sourcePath: 'Plain.md', sourceSizeBytes: 1, title: 'Plain Title'
  });
}

it('lists removed sources without any body and serves the body for one selected entry', async () => {
  cacheBody();
  const list = await loadRemovedSources();
  expect(list.entries).toEqual([expect.objectContaining({
    content: null, content_preview: null, has_source_update: true, source_path: 'Plain.md', title: 'Plain Title'
  })]);
  expect(JSON.stringify(list)).not.toContain(BODY_MARK);
  expect(readDocument()?.content).toContain(BODY_MARK);
  expect(loadRemovedSourceDocument(RULE, 'missing.md')).toBeNull();
});

it('lists a removed source whose cache is absent with a title from its path', async () => {
  const list = await loadRemovedSources();
  expect(list.entries).toEqual([expect.objectContaining({ content: null, title: 'Plain' })]);
  expect(readDocument()).toBeNull();
});

it('refuses to import a removed Readwise source again and leaves its entry and body alone', async () => {
  cacheBody();
  const readItem = () => openDatabaseConnection().sqlite.prepare('SELECT * FROM keep_import_items').all();
  const before = readItem();

  await expect(restoreRemovedSource(RULE, 'Plain.md')).resolves.toMatchObject({ node_id: null, status: 'failed' });

  expect(readItem()).toEqual(before);
  expect((await loadRemovedSources()).entries).toHaveLength(1);
  expect(readDocument()?.content).toContain(BODY_MARK);
  expect(openDatabaseConnection().sqlite.prepare('SELECT COUNT(*) FROM nodes WHERE title = ?').pluck().get('Plain Title')).toBe(0);
});
