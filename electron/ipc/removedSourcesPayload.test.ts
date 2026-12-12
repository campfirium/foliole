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
import { upsertKeepImportItem } from '../database/keepImportItems.js';
import { initializeDatabase } from '../database/migrate.js';
import { reconcileKeepImportCatalog } from '../import/keepImportCatalogReconcile.js';
import { buildKeepImportSourceDescriptor, resolveKeepImportRuleConfig } from '../import/keepImportManualSource.js';
import { saveImportManagerSettings } from '../import/importManagerSettings.js';

import { loadRemovedSourceDocument, loadRemovedSources, refreshRemovedSourceCaches } from './removedSourcesPayload.js';

const RULE = 'removed-payload-readwise';
const AT = '2026-12-12T00:00:00.000Z';
const BODY_MARK = 'Body sentence that must not ride along with the list.';
let root = '';
let highlightDir = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-removed-payload-'));
  stateRoot = path.join(root, 'state');
  initializeDatabase();
  const primaryPath = path.join(root, 'readwise', 'Full Document Contents', 'Articles');
  highlightDir = path.join(root, 'readwise', 'Articles');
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

async function readDocument() {
  return loadRemovedSourceDocument(RULE, 'Plain.md');
}

it('lists removed sources without any body and serves the body for one selected entry', async () => {
  await refreshRemovedSourceCaches();
  const list = await loadRemovedSources();
  expect(list.entries).toEqual([expect.objectContaining({
    content: null, content_preview: null, has_source_update: true, source_path: 'Plain.md', title: expect.any(String)
  })]);
  expect(JSON.stringify(list)).not.toContain(BODY_MARK);
  expect((await readDocument())?.content).toContain(BODY_MARK);
  expect(loadRemovedSourceDocument(RULE, 'missing.md')).toBeNull();
});

it('lists a removed source whose cache is absent with a title from its path', async () => {
  const list = await loadRemovedSources();
  expect(list.entries).toEqual([expect.objectContaining({ content: null, title: 'Plain' })]);
  expect(await readDocument()).toBeNull();
});

it('learns a highlight-only change of a removed source only through the dedicated refresh', async () => {
  await refreshRemovedSourceCaches();
  expect((await readDocument())?.content).not.toContain('Fresh highlight about caching');

  await fs.writeFile(path.join(highlightDir, 'Plain.md'), '# Plain Title\n\n## Highlights\n\nFresh highlight about caching\n');
  const config = resolveKeepImportRuleConfig(RULE);
  if (!config) throw new Error('Fixture rule unavailable');
  await reconcileKeepImportCatalog(config, [await buildKeepImportSourceDescriptor(config, 'Plain.md')]);
  expect((await readDocument())?.content).not.toContain('Fresh highlight about caching');
  expect(openDatabaseConnection().sqlite.prepare('SELECT COUNT(*) FROM keep_import_item_cache').pluck().get()).toBe(1);

  await refreshRemovedSourceCaches();
  expect((await readDocument())?.content).toContain('Fresh highlight about caching');
});
