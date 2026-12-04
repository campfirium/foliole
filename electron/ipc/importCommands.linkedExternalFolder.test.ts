// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appDataDir = '';
vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: appDataDir, app_cache_dir: path.join(appDataDir, 'cache'),
    app_config_dir: path.join(appDataDir, 'config'), app_log_dir: path.join(appDataDir, 'logs')
  })
}));
vi.mock('electron', () => ({
  app: { getPath: () => appDataDir, isPackaged: false },
  BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [], getFocusedWindow: () => null },
  dialog: {}
}));
vi.mock('../import/managedInboxEvents.js',() => ({ notifyManagedInboxUpdated: vi.fn() }));

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { listNodeAttachments } from '../database/attachments.js';
import { closeDatabaseConnection } from '../database/connection.js';
import { refreshExternalSearchIndexes } from '../database/externalSearchCache.js';
import { loadExternalSearchBrowseEntries } from '../database/externalSearchCacheRead.js';
import { saveExternalSearchFolders } from '../database/externalSearchFolders.js';
import { initializeDatabase } from '../database/migrate.js';

import { handleImportCommand } from './importCommands.js';

let root = '';

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-linked-external-')));
  appDataDir = path.join(root, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(root, { recursive: true, force: true });
});

it('keeps folder attachments and the imported mark for a folder registered through a link', async () => {
  const target = path.join(root, 'target');
  await fs.mkdir(path.join(target, 'attachments'), { recursive: true });
  await fs.mkdir(path.join(target, 'notes'), { recursive: true });
  await fs.writeFile(path.join(target, 'attachments', 'cover.png'),
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1]));
  await fs.writeFile(path.join(target, 'notes', 'topic.md'), '# Topic\n\n![Cover](cover.png)');
  const linked = path.join(root, 'linked');
  await fs.symlink(target, linked, 'junction');
  saveExternalSearchFolders([{
    attachment_mode: 'document_relative_first_then_fixed_root',
    attachment_root_path: path.join(linked, 'attachments'),
    excluded_dirs: [], folder_path: linked, id: 'folder-1'
  }]);
  await refreshExternalSearchIndexes();
  const address = path.join(linked, 'notes', 'topic.md');

  const result = await handleImportCommand({
    command: NATIVE_COMMANDS.importExternalSearchDocument, args: { absolute_path: address }
  }) as { node_id: string; result_status: string };

  expect(result.result_status).toBe('imported');
  expect(listNodeAttachments(result.node_id)).toHaveLength(1);
  expect(loadExternalSearchBrowseEntries('folder-1').find((entry) => entry.absolute_path === address))
    .toMatchObject({ imported_node_id: result.node_id });
});
