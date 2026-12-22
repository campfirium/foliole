// @vitest-environment node
import { existsSync, promises as fs, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ choose: vi.fn(), locale: vi.fn(), open: vi.fn(), quit: vi.fn(), relaunch: vi.fn(), reveal: vi.fn() }));
let root = '';
vi.mock('electron', () => ({ app: { getLocale: native.locale, quit: native.quit, relaunch: native.relaunch },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showMessageBox: native.choose, showOpenDialog: native.open }, shell: { showItemInFolder: native.reveal } }));
vi.mock('./ipc/boot.js', () => ({ appendBootEvent: vi.fn() }));
vi.mock('./diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: vi.fn() }));
vi.mock('./ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(root, 'app'), app_cache_dir: path.join(root, 'cache'),
  app_config_dir: path.join(root, 'config'), app_log_dir: path.join(root, 'logs'),
  documents_dir: path.join(root, 'Documents')
}) }));

import { createSyncGroupDeviceIdentity, devicePathFlavorFromCanonicalLibraryPath } from '../lib/platform/syncGroupUnifiedContract.js';

import { createApplicationDatabaseBackup } from './database/backupRestore.js';
import { loadBackupRestorePendingSync } from './database/backupRestorePendingSync.js';
import { loadBackupSettings, saveBackupSettings } from './database/backupSettings.js';
import { closeDatabaseConnection, openDatabaseConnection } from './database/connection.js';
import { LibraryFileDamagedError } from './database/integrity.js';
import { waitForManagedSafetySnapshotSettlements } from './database/managedSafetySnapshots.js';
import { DATABASE_SCHEMA_VERSION, initializeDatabase } from './database/migrate.js';
import { upsertNodeSnapshot } from './database/nodeMutations.js';
import { finishInterruptedBackupRestore } from './database/restoredLibraryCompletion.js';
import { stopSearchAliasMirror } from './database/searchAliasMirror.js';
import { createDesktopSyncGroup, loadDesktopSyncGroup } from './database/syncGroupStore.js';
import { resetUpgradeBackupOverrideForTest, UpgradeBackupFolderError } from './database/upgradeBackupLocation.js';
import { loadDesktopLibraryWriterBinding } from './deviceAnchorStore.js';
import { loadStartupErrorSurface } from './startupErrorSurface.js';
import { isDesktopCompanionSyncParticipating } from './sync/desktopCompanionSyncPreference.js';

beforeEach(async () => {
  vi.resetAllMocks();
  native.locale.mockReturnValue('zh-CN');
  resetUpgradeBackupOverrideForTest();
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-startup-dialogs-'));
  vi.stubEnv('FOLIOLE_ELECTRON_TEST_STATE_ROOT', root);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(async () => {
  await waitForManagedSafetySnapshotSettlements();
  stopSearchAliasMirror();
  closeDatabaseConnection();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(root, { recursive: true, force: true });
});

const startup = () => initializeDatabase(undefined, { deferSearchIndex: true, rebindMemberIdentity: true });
const title = () => openDatabaseConnection().sqlite.prepare("SELECT title FROM nodes WHERE id = 'topic'").pluck().get();

function seed(text: string) {
  upsertNodeSnapshot({ nodeId: 'topic', parentNodeId: null, kind: 'topic', title: text, content: text,
    isTitleManual: true, reveal: null, anchorLink: null, position: 0,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: new Date().toISOString() });
}

function joinGroup() {
  const { dbPath } = openDatabaseConnection();
  const { deviceAnchor } = loadDesktopLibraryWriterBinding(dbPath);
  createDesktopSyncGroup({ device: createSyncGroupDeviceIdentity({ device_anchor: deviceAnchor, group_id: 'group',
    library_path: dbPath, path_flavor: devicePathFlavorFromCanonicalLibraryPath(dbPath) }),
  deviceName: 'This desktop', displayName: 'group', platform: 'darwin',
  workgroupKey: Buffer.alloc(32, 7).toString('base64url') });
}

function failStartup() {
  let failure: unknown;
  try { startup(); } catch (error) { failure = error; }
  closeDatabaseConnection();
  return failure;
}

async function showFailure(error: unknown) {
  const window = { isDestroyed: () => false, isVisible: () => true } as unknown as BrowserWindow;
  await loadStartupErrorSurface({ error, loadMainWindow: vi.fn(), moduleLabel: 'Database migration', window });
}

async function damagedLibraryWithBackup() {
  const { dbPath } = initializeDatabase();
  seed('Backed up');
  joinGroup();
  const backup = await createApplicationDatabaseBackup();
  closeDatabaseConnection();
  for (const suffix of ['-wal', '-shm']) rmSync(`${dbPath}${suffix}`, { force: true });
  writeFileSync(dbPath, Buffer.alloc(8192, 'damaged '));
  return { backup: backup.destinationPath, damaged: readFileSync(dbPath), dbPath };
}

it('stops on a damaged library, leaves the file in place and says where it and the latest backup are', async () => {
  const { damaged, dbPath } = await damagedLibraryWithBackup();
  native.choose.mockResolvedValueOnce({ response: 1 }).mockResolvedValueOnce({ response: 2 });
  const failure = failStartup();
  expect(failure).toBeInstanceOf(LibraryFileDamagedError);
  await showFailure(failure);
  expect(native.choose).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    message: '无法打开资料库', detail: expect.stringMatching(/最近的备份：\d{4}年/u) }));
  expect(native.choose.mock.calls[0]?.[1].detail).toContain(dbPath);
  expect(native.reveal).toHaveBeenCalledWith(dbPath);
  expect(native.quit).toHaveBeenCalledOnce();
  expect(native.relaunch).not.toHaveBeenCalled();
  expect(readFileSync(dbPath)).toEqual(damaged);
  expect(existsSync(path.join(path.dirname(dbPath), 'recovery'))).toBe(false);
});

it('restores the chosen backup, keeps the damaged file and leaves device sync paused', async () => {
  const { backup, damaged, dbPath } = await damagedLibraryWithBackup();
  native.choose.mockResolvedValueOnce({ response: 0 });
  native.open.mockResolvedValueOnce({ canceled: false, filePaths: [backup] });
  await showFailure(failStartup());
  expect(native.open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ defaultPath: backup }));
  expect(native.relaunch).toHaveBeenCalledOnce();

  startup();
  expect(await finishInterruptedBackupRestore()).toBe(true);
  expect(title()).toBe('Backed up');
  expect(loadDesktopSyncGroup()?.group_id).toBe('group');
  expect(loadBackupRestorePendingSync()?.groupId).toBe('group');
  expect(isDesktopCompanionSyncParticipating()).toBe(false);
  const recovery = path.join(path.dirname(dbPath), 'recovery');
  const kept = readdirSync(recovery).filter((name) => name.endsWith('.db'));
  expect(kept).toHaveLength(1);
  expect(readFileSync(path.join(recovery, kept[0] ?? ''))).toEqual(damaged);
  expect(readdirSync(path.dirname(dbPath)).filter((name) => name.startsWith('.foliole-restore'))).toEqual([]);
});

it('leaves the library file alone when the chosen file is not a usable backup', async () => {
  const { damaged, dbPath } = await damagedLibraryWithBackup();
  const other = path.join(root, 'other.db');
  writeFileSync(other, 'not a backup');
  native.choose.mockResolvedValueOnce({ response: 0 }).mockResolvedValueOnce({ response: 2 });
  native.open.mockResolvedValueOnce({ canceled: false, filePaths: [other] });
  await showFailure(failStartup());
  expect(native.choose.mock.calls[1]?.[1].message).toBe('无法从这个备份恢复');
  expect(native.relaunch).not.toHaveBeenCalled();
  expect(readFileSync(dbPath)).toEqual(damaged);
});

function upgradeWithUnpluggedDrive() {
  initializeDatabase();
  seed('Kept');
  const drive = path.join(root, 'drive');
  const folder = path.join(drive, 'Foliole');
  saveBackupSettings({ ...loadBackupSettings(), backup_dir: folder });
  openDatabaseConnection().sqlite.pragma(`user_version = ${DATABASE_SCHEMA_VERSION - 1}`);
  closeDatabaseConnection();
  rmSync(drive, { recursive: true, force: true });
  writeFileSync(drive, 'not a folder');
  return { drive, folder };
}

it('restarts only once the backup folder can be used again', async () => {
  const { drive, folder } = upgradeWithUnpluggedDrive();
  const failure = failStartup();
  expect(failure).toBeInstanceOf(UpgradeBackupFolderError);
  native.choose.mockResolvedValueOnce({ response: 0 }).mockImplementationOnce(async () => {
    rmSync(drive);
    return { response: 0 };
  });
  await showFailure(failure);
  expect(native.choose).toHaveBeenCalledTimes(2);
  expect(native.choose.mock.calls[0]?.[1].detail).toContain(`备份文件夹：${folder}`);
  expect(native.relaunch).toHaveBeenCalledOnce();
  startup();
  await waitForManagedSafetySnapshotSettlements();
  expect(readdirSync(folder)).toHaveLength(1);
});

it('backs up one upgrade to this computer without changing the chosen backup folder', async () => {
  const { folder } = upgradeWithUnpluggedDrive();
  native.locale.mockReturnValue('en-US');
  native.choose.mockResolvedValueOnce({ response: 1 });
  await showFailure(failStartup());
  expect(native.choose.mock.calls[0]?.[1].buttons).toEqual(['Try Again', 'Back Up to This Computer', 'Quit']);

  resetUpgradeBackupOverrideForTest();
  startup();
  await waitForManagedSafetySnapshotSettlements();
  expect(title()).toBe('Kept');
  expect(openDatabaseConnection().sqlite.pragma('user_version', { simple: true })).toBe(DATABASE_SCHEMA_VERSION);
  expect(readdirSync(path.join(root, 'Documents', 'Foliole', 'Backups'))).toHaveLength(1);
  expect(loadBackupSettings().backup_dir).toBe(folder);

  openDatabaseConnection().sqlite.pragma(`user_version = ${DATABASE_SCHEMA_VERSION - 1}`);
  resetUpgradeBackupOverrideForTest();
  closeDatabaseConnection();
  expect(failStartup()).toBeInstanceOf(UpgradeBackupFolderError);
});
