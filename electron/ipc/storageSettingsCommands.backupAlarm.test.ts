// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

import { handleSettingsStorageCommand } from './storageSettingsCommands.js';

const reconcile = vi.hoisted(() => vi.fn());
vi.mock('electron', () => ({ app: { getPath: () => '', on: vi.fn() }, shell: {}, BrowserWindow: class {} }));
vi.mock('../automaticBackupScheduler.js', () => ({ requestAutomaticBackupReconcile: reconcile }));
vi.mock('../database/backupSettings.js', () => ({ loadBackupSettings: vi.fn(), saveBackupSettings: vi.fn(() => ({})) }));
vi.mock('./libraryPaths.js', () => ({ loadLibraryPathSettings: vi.fn(), loadLibraryPathSettingsSync: vi.fn(),
  openImportRoot: vi.fn(), updateLibraryPathSetting: vi.fn(async () => ({})) }));

beforeEach(() => reconcile.mockClear());

it('re-arms the backup alarm after the backup settings are saved', async () => {
  await handleSettingsStorageCommand(NATIVE_COMMANDS.saveBackupSettings, { settings: {} }, null);

  expect(reconcile).toHaveBeenCalledTimes(1);
});
