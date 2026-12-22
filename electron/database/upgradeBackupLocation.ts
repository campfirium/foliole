import { accessSync, constants, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { resolveBootstrapLibraryPaths } from '../ipc/libraryPathBootstrap.js';
import { resolveAppPaths } from '../ipc/paths.js';

import { normalizeBackupSettings } from './backupSettings.js';
import { loadJsonSetting } from './settingsStore.js';

export class UpgradeBackupFolderError extends Error {
  constructor(readonly directory: string, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'UpgradeBackupFolderError';
  }
}

let useThisComputer: boolean | null = null;

const requestPath = () => path.join(resolveAppPaths().app_config_dir, 'back-up-next-upgrade-here');

/** Kept in a file because a sandboxed app cannot pass arguments to its own relaunch. */
export function requestUpgradeBackupOnThisComputer() {
  mkdirSync(path.dirname(requestPath()), { recursive: true });
  writeFileSync(requestPath(), '');
}

/** The user's choice covers one start: the request is used up here, and the saved backup folder never changes. */
export function resolveUpgradeBackupOverride() {
  if (useThisComputer === null) {
    useThisComputer = existsSync(requestPath());
    if (useThisComputer) rmSync(requestPath(), { force: true });
  }
  return useThisComputer ? path.join(resolveBootstrapLibraryPaths().library_home, 'Backups') : undefined;
}

export function resetUpgradeBackupOverrideForTest() {
  useThisComputer = null;
}

export function isBackupFolderUsable(directory: string) {
  try {
    mkdirSync(directory, { recursive: true });
    accessSync(directory, constants.R_OK | constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Only a folder the user picked can be swapped for the local one, so other failures pass through unchanged. */
export function describeUpgradeBackupFailure(error: unknown) {
  if (resolveUpgradeBackupOverride()) return error;
  const directory = normalizeBackupSettings(loadJsonSetting('backup_settings')).backup_dir;
  return directory && !isBackupFolderUsable(directory) ? new UpgradeBackupFolderError(directory, error) : error;
}
