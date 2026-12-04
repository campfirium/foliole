// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-managed-folder-migration-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { DATABASE_SCHEMA_VERSION } from '../../lib/core/database/databaseSchemaVersion.js';
import { upsertExternalResourceSyncState } from '../../lib/core/database/externalResourceSyncState.js';
import { initializeDatabaseSchema } from '../../lib/core/database/migrations.js';
import { computeSyncContentHash } from '../../lib/core/database/syncState.js';
import { buildCanonicalSyncTombstone } from '../../lib/core/sync/canonicalSyncTombstone.js';
import { applySyncObjectsWithDbPort } from '../../lib/core/sync/syncObjectApplyExecutor.js';

import { createBetterSqliteDbPort } from './betterSqliteDbPort.js';
import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { closeExternalSearchCacheDatabase } from './externalSearchCacheDatabase.js';
import { saveExternalSearchFolders } from './externalSearchFolders.js';
import { listLocalFiles, readLocalFile } from './localFiles.js';
import { initializeDatabase } from './migrate.js';
import { loadSyncObjects } from './syncObjects.js';

const OPENED = 'opened-external-documents';
const READWISE = 'readwise-reader-import-articles';
const OLD_TIME = '2026-01-01T00:00:00.000Z';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-managed-folder-migration-'));
  await startDevice('device');
});

afterEach(async () => {
  closeDevice();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function closeDevice() {
  closeExternalSearchCacheDatabase();
  closeDatabaseConnection();
}

async function startDevice(name: string) {
  closeDevice();
  mockedAppDataDir = path.join(tempRoot, name);
  initializeDatabase();
}

function driver() {
  return openDatabaseConnection().driver;
}

/** Writes the rows an earlier build stored when the sidebar saved a view as an external folder. */
function seedStoredFolder(id: string, folderPath: string, owner = 'other-desktop') {
  const sourceRef = `external:${id}`;
  driver().execute(
    `INSERT INTO desktop_sources (source_ref, source_type, config_ref, host_name, host_platform, root_path, path_flavor,
       type_settings_json, created_at, updated_at) VALUES (?, 'external', ?, 'Desk', 'darwin', ?, 'posix', ?, ?, ?)`,
    [sourceRef, id, folderPath, JSON.stringify({ ownerDeviceIdentityKey: owner }), OLD_TIME, OLD_TIME]
  );
  driver().execute(
    `INSERT INTO external_search_folders (id, folder_path, attachment_mode, excluded_dirs_json, status,
       document_count, created_at, updated_at, source_ref)
     VALUES (?, ?, 'document_relative_first_then_fixed_root', '[]', 'idle', 0, ?, ?, ?)`,
    [id, folderPath, OLD_TIME, OLD_TIME, sourceRef]
  );
  upsertExternalResourceSyncState(driver(), {
    objectType: 'external_folder', objectId: id, contentHash: 'pending', lastModifiedByHostName: 'Desk',
    updatedAt: OLD_TIME, syncDirty: true
  });
  const [record] = loadSyncObjects([id], ['external_folder']);
  const hash = computeSyncContentHash('external_folder', JSON.parse(record!.payload_json!));
  driver().execute("UPDATE sync_object_state SET content_hash = ? WHERE object_type = 'external_folder' AND object_id = ?",
    [hash, id]);
  return loadSyncObjects([id], ['external_folder'])[0]!;
}

function seedReadwiseDocument() {
  driver().execute(
    `INSERT INTO external_documents (document_id, folder_id, relative_path, file_name, extension, source_size_bytes,
       source_modified_at, source_modified_ms, content_hash, title, content, indexed_at, is_present, created_at, updated_at)
     VALUES ('readwise-doc', ?, 'a.md', 'a.md', 'md', 4, '2026-01-01T00:00:00.000Z', 0, 'hash', 'A', 'body', ?, 1, ?, ?)`,
    [READWISE, OLD_TIME, OLD_TIME, OLD_TIME]
  );
}

function upgradeFromPreviousSchema() {
  const { sqlite } = openDatabaseConnection();
  sqlite.pragma(`user_version = ${DATABASE_SCHEMA_VERSION - 1}`);
  initializeDatabaseSchema(sqlite);
}

function folderIds() {
  return driver().queryAll<{ id: string }>('SELECT id FROM external_search_folders ORDER BY id').map((row) => row.id);
}

function sourceRefs() {
  return driver().queryAll<{ source_ref: string }>(
    "SELECT source_ref FROM desktop_sources WHERE source_type = 'external' ORDER BY source_ref"
  ).map((row) => row.source_ref);
}

function folderStates() {
  return driver().queryAll<{ deleted: number; object_id: string; sync_dirty: number }>(
    `SELECT object_id, deleted_at IS NOT NULL AS deleted, sync_dirty FROM sync_object_state
     WHERE object_type = 'external_folder' ORDER BY object_id`
  );
}

function readDocuments() {
  return driver().queryAll('SELECT document_id, folder_id, content, is_present, updated_at FROM external_documents');
}

function apply(records: ReturnType<typeof loadSyncObjects>) {
  const skipped: unknown[] = [];
  return applySyncObjectsWithDbPort(createBetterSqliteDbPort(openDatabaseConnection().sqlite), records, {
    onSkippedRecord: (_record, reason) => skipped.push(reason)
  }).then((applied) => ({ applied, skipped }));
}

function tombstone(id: string) {
  return {
    object_type: 'external_folder' as const, object_id: id, payload_json: null,
    content_hash: computeSyncContentHash('external_folder', buildCanonicalSyncTombstone(id)),
    deleted_at: '2026-02-01T00:00:00.000Z', updated_at: '2026-02-01T00:00:00.000Z'
  };
}

it('retires a stored Opened folder with a synced deletion and keeps real folders and opened files', async () => {
  const openedFile = path.join(tempRoot, 'recent.md');
  const realFolder = path.join(tempRoot, 'library');
  await fs.mkdir(realFolder);
  await fs.writeFile(openedFile, '# Recent', 'utf8');
  await readLocalFile(openedFile);
  saveExternalSearchFolders([{ id: 'real', folder_path: realFolder, excluded_dirs: [],
    attachment_mode: 'document_relative_first_then_fixed_root', attachment_root_path: null }]);
  seedStoredFolder(OPENED, 'Local');
  const filesBefore = listLocalFiles();
  const realBefore = loadSyncObjects(['real'], ['external_folder']);

  upgradeFromPreviousSchema();

  expect(folderIds()).toEqual(['real']);
  expect(sourceRefs()).not.toContain(`external:${OPENED}`);
  expect(folderStates()).toContainEqual({ object_id: OPENED, deleted: 1, sync_dirty: 1 });
  expect(loadSyncObjects(['real'], ['external_folder'])).toEqual(realBefore);
  expect(listLocalFiles()).toEqual(filesBefore);
  expect(filesBefore).toHaveLength(1);
});

it('forgets a stored Readwise folder without publishing a deletion or touching its documents', () => {
  seedStoredFolder(READWISE, '/readwise/articles');
  seedReadwiseDocument();
  const documentsBefore = readDocuments();

  upgradeFromPreviousSchema();

  expect(folderIds()).toEqual([]);
  expect(sourceRefs()).toEqual([]);
  expect(folderStates()).toEqual([]);
  expect(readDocuments()).toEqual(documentsBefore);
});

it('leaves a library without stored views unchanged', () => {
  upgradeFromPreviousSchema();

  expect(folderStates()).toEqual([]);
});

it('ignores stored views sent by an older device, including a Readwise folder deletion', async () => {
  const records = [seedStoredFolder(OPENED, 'Local'), seedStoredFolder(READWISE, '/readwise/articles')];
  await startDevice('receiver');
  seedReadwiseDocument();
  const documentsBefore = readDocuments();

  const { skipped } = await apply([...records, tombstone(READWISE)]);

  expect(skipped).toEqual([]);
  expect(folderIds()).toEqual([]);
  expect(folderStates()).toEqual([]);
  expect(readDocuments()).toEqual(documentsBefore);
});

it('applies the Opened deletion over a local copy owned by another desktop and keeps it deleted', async () => {
  const olderRecord = seedStoredFolder(OPENED, 'Local', 'sender-desktop');
  await startDevice('receiver');
  seedStoredFolder(OPENED, 'Local', 'receiver-desktop');

  const deletion = await apply([tombstone(OPENED)]);
  const resent = await apply([{ ...olderRecord, updated_at: '2026-03-01T00:00:00.000Z' }]);

  expect([...deletion.skipped, ...resent.skipped]).toEqual([]);
  expect(folderIds()).toEqual([]);
  expect(sourceRefs()).toEqual([]);
  expect(folderStates()).toEqual([expect.objectContaining({ object_id: OPENED, deleted: 1 })]);
});
