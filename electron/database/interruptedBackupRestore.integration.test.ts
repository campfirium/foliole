// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let root = '';
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(root, 'data'), app_cache_dir: path.join(root, 'cache'),
  app_config_dir: path.join(root, 'config'), app_log_dir: path.join(root, 'logs')
}) }));

import { createSyncGroupDeviceIdentity, devicePathFlavorFromCanonicalLibraryPath } from '../../lib/platform/syncGroupUnifiedContract.js';
import { loadDesktopLibraryWriterBinding } from '../deviceAnchorStore.js';
import { isDesktopCompanionSyncParticipating } from '../sync/desktopCompanionSyncPreference.js';

import { createApplicationDatabaseBackup, restoreApplicationDatabaseBackup } from './backupRestore.js';
import { loadBackupRestorePendingSync } from './backupRestorePendingSync.js';
import { inspectBackupRestoreSync } from './backupRestoreSyncPreview.js';
import { loadBackupSettings, saveBackupSettings } from './backupSettings.js';
import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { initializeDatabase } from './migrate.js';
import { upsertNodeSnapshot } from './nodeMutations.js';
import { finishInterruptedBackupRestore } from './restoredLibraryCompletion.js';
import * as aliases from './searchAliasMirror.js';
import { createDesktopSyncGroup, loadDesktopSyncGroup } from './syncGroupStore.js';
import { loadUnfinishedBackupRestore } from './unfinishedBackupRestore.js';
import { loadWorkspaceSnapshot } from './workspaceSnapshot.js';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-restore-interrupted-'));
  vi.stubEnv('FOLIOLE_ELECTRON_TEST_STATE_ROOT', root);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  initializeDatabase();
  seed('backup');
});
afterEach(async () => {
  vi.restoreAllMocks();
  aliases.stopSearchAliasMirror();
  closeDatabaseConnection();
  vi.unstubAllEnvs();
  await fs.rm(root, { recursive: true, force: true });
});

const driver = () => openDatabaseConnection().driver;
const content = () => loadWorkspaceSnapshot({ includeBody: true })?.nodesById.topic?.content;
const sourceEpoch = () => driver().queryOne<{ source_epoch: string }>('SELECT source_epoch FROM sync_state_sequence')?.source_epoch;

function seed(text: string) {
  upsertNodeSnapshot({ nodeId: 'topic', parentNodeId: null, kind: 'topic', title: text, content: text,
    isTitleManual: true, reveal: null, anchorLink: null, position: 0,
    createdAt: '2026-10-01T00:00:00.000Z', updatedAt: new Date().toISOString() });
}

function joinGroup(id: string) {
  const { dbPath } = openDatabaseConnection();
  const { deviceAnchor } = loadDesktopLibraryWriterBinding(dbPath);
  createDesktopSyncGroup({ device: createSyncGroupDeviceIdentity({ device_anchor: deviceAnchor, group_id: id,
    library_path: dbPath, path_flavor: devicePathFlavorFromCanonicalLibraryPath(dbPath) }),
  deviceName: 'This desktop', displayName: id, platform: 'darwin',
  workgroupKey: Buffer.alloc(32, 7).toString('base64url') });
}

/** Restores for real, but leaves the library file as it was the moment the backup took its place. */
async function restoreKilledAfterReplacement(file: string, action: 'local' | 'overwrite' | 'pause') {
  const { dbPath } = openDatabaseConnection();
  const { revision } = await inspectBackupRestoreSync(file);
  const rename = fs.rename.bind(fs);
  const killedCopy = path.join(root, 'killed.db');
  const spy = vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
    await rename(from, to);
    if (to === dbPath) await fs.copyFile(dbPath, killedCopy);
  });
  await restoreApplicationDatabaseBackup({ sourcePath: file, choice: { source: 'current', action, revision } });
  spy.mockRestore();
  aliases.stopSearchAliasMirror();
  closeDatabaseConnection();
  for (const suffix of ['', '-wal', '-shm']) await fs.rm(`${dbPath}${suffix}`, { force: true });
  await rename(killedCopy, dbPath);
}

async function startAgain() {
  initializeDatabase(undefined, { deferSearchIndex: true, rebindMemberIdentity: true });
  await finishInterruptedBackupRestore();
}

for (const action of ['overwrite', 'pause'] as const) {
  it(`keeps the chosen ${action} and this device's group when the app dies during a restore`, async () => {
    const backup = await createApplicationDatabaseBackup();
    const backupEpoch = sourceEpoch();
    joinGroup('current');
    seed('current');
    const identity = loadDesktopSyncGroup()?.local_device_identity_key;
    saveBackupSettings({ ...loadBackupSettings(), safety_max_count: 7 });
    await restoreKilledAfterReplacement(backup.destinationPath, action);

    await startAgain();

    expect(content()).toBe('backup');
    expect(loadDesktopSyncGroup()).toMatchObject({ group_id: 'current', local_device_identity_key: identity });
    expect(sourceEpoch()).not.toBe(backupEpoch);
    expect(Boolean(loadBackupRestorePendingSync())).toBe(action === 'pause');
    expect(isDesktopCompanionSyncParticipating()).toBe(action === 'overwrite');
    expect(driver().queryAll('SELECT restore_id FROM sync_group_restore_events')).toHaveLength(action === 'pause' ? 0 : 1);
    expect(loadBackupSettings().safety_max_count).toBe(7);
    expect(loadUnfinishedBackupRestore(driver())).toBeNull();
  });
}

it('does not rejoin the group stored in a backup when a local-only restore dies', async () => {
  joinGroup('left-behind');
  const backup = await createApplicationDatabaseBackup();
  driver().execute('DELETE FROM sync_group_local_state');
  await restoreKilledAfterReplacement(backup.destinationPath, 'local');
  await startAgain();
  expect(content()).toBe('backup');
  expect(loadDesktopSyncGroup()).toBeNull();
  expect(isDesktopCompanionSyncParticipating()).toBe(false);
});

it('starts the remaining work over when finishing is interrupted as well', async () => {
  const backup = await createApplicationDatabaseBackup();
  joinGroup('current');
  await restoreKilledAfterReplacement(backup.destinationPath, 'overwrite');
  vi.spyOn(aliases, 'startSearchAliasMirror').mockRejectedValueOnce(new Error('died again'));
  await expect(startAgain()).rejects.toThrow('died again');
  closeDatabaseConnection();
  await startAgain();
  expect(loadDesktopSyncGroup()?.group_id).toBe('current');
  expect(driver().queryAll('SELECT restore_id FROM sync_group_restore_events')).toHaveLength(1);
  expect(await finishInterruptedBackupRestore()).toBe(false);
});
