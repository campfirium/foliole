// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/x';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));
vi.mock('./managedInboxEvents.js', () => ({ notifyManagedInboxUpdated: vi.fn() }));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertNodeSnapshot } from '../database/nodeMutations.js';

import { saveImportManagerSettings } from './importManagerSettings.js';
import { runKeepImportRule } from './keepImportService.js';
import { createGenericKeepImportConfig } from './keepImportService.test-support.js';
import { loadNodeSourceUpdatePreview } from './nodeSourceUpdatePreview.js';
import { clearWatchedSourceUpdate } from './watchedSourceUpdate.js';

const RULE_ID = 'draft-import-source-1';
let tempRoot = '';
beforeEach(async () => {
  closeDatabaseConnection();
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 't1103-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  await initializeDatabase();
});
afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function seedChangedSource() {
  const dir = path.join(tempRoot, 'watched');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'entry.md');
  const rule = createGenericKeepImportConfig(dir, RULE_ID, 'adopt');
  saveImportManagerSettings({
    sources: [{ actionMode: 'keep', archivePath: '', id: RULE_ID, highlightMode: 'merged',
      highlightPath: '', keepPreview: null, keepState: 'enabled', primaryPath: dir }]
  });
  const changeFile = async (text: string) => {
    await fs.writeFile(file, text, 'utf8');
    await runKeepImportRule(rule);
  };
  await changeFile('First text');
  await changeFile('Second text from disk');
  const { latest_node_id: id } = openDatabaseConnection().sqlite
    .prepare(`SELECT latest_node_id FROM import_sources WHERE source_name = 'entry.md'`)
    .get() as { latest_node_id: string };
  const node = openDatabaseConnection().sqlite
    .prepare('SELECT parent_id, title, created_at FROM nodes WHERE id = ?')
    .get(id) as { parent_id: string | null; title: string; created_at: string };
  const setBody = (body: string) => upsertNodeSnapshot({
    anchorLink: null, content: body, createdAt: node.created_at, isTitleManual: false, kind: 'topic',
    nodeId: id, parentNodeId: node.parent_id, position: null, priority: null, reveal: null,
    title: node.title, updatedAt: new Date().toISOString()
  });
  return { changeFile, id, setBody };
}

const signatureOf = async (id: string) => (await loadNodeSourceUpdatePreview(id))?.source_signature ?? '';

it('offers the changed file with a signature and no inbox update id', async () => {
  const { id } = await seedChangedSource();
  const preview = await loadNodeSourceUpdatePreview(id);
  expect(preview).toMatchObject({ kind: 'source_update', updated_content: 'Second text from disk' });
  expect(preview?.incoming_update_id).toBeUndefined();
  expect(preview?.source_signature).toBeTruthy();
});

it('stays quiet after a dismiss until the file changes again', async () => {
  const { changeFile, id } = await seedChangedSource();
  expect(clearWatchedSourceUpdate(id, await signatureOf(id))).toEqual({ node_id: id, status: 'cleared' });
  await expect(loadNodeSourceUpdatePreview(id)).resolves.toBeNull();
  await changeFile('Third text from disk, longer');
  await expect(loadNodeSourceUpdatePreview(id)).resolves.toMatchObject({ updated_content: 'Third text from disk, longer' });
});

it('keeps the notice when the file moved on after the comparison was opened', async () => {
  const { changeFile, id } = await seedChangedSource();
  const stale = await signatureOf(id);
  await changeFile('Third text from disk, longer');
  expect(clearWatchedSourceUpdate(id, stale)).toEqual({ node_id: id, status: 'unavailable' });
  await expect(loadNodeSourceUpdatePreview(id)).resolves.toMatchObject({ updated_content: 'Third text from disk, longer' });
});

it('stays quiet after the user took the new text and edits again', async () => {
  const { id, setBody } = await seedChangedSource();
  setBody('Second text from disk');
  await expect(loadNodeSourceUpdatePreview(id)).resolves.toBeNull();
  setBody('Second text from disk\n\nMy own later note');
  await expect(loadNodeSourceUpdatePreview(id)).resolves.toBeNull();
});
