import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import type { NativeExtraBackupProblem, NativeExtraBackupResult } from '../../lib/platform/nativeUtilityContract.js';

import { listManagedDatabaseBackups } from './backupCatalog.js';
import { assertBackupDirectoryPath } from './backupDirectoryPaths.js';

export type ExtraBackupCopyResult = NativeExtraBackupResult;

export interface CopyExtraBackupOptions {
  disposeFile: (filePath: string) => Promise<void>;
  extraBackupDir: string;
  maxCount: number;
  primaryBackupDir: string;
  sourcePath: string;
}

export function disabledExtraBackupResult(): ExtraBackupCopyResult {
  return { destinationPath: null, errorMessage: null, status: 'disabled' };
}

export async function copyExtraBackup(options: CopyExtraBackupOptions): Promise<ExtraBackupCopyResult> {
  if (!options.extraBackupDir) {
    return disabledExtraBackupResult();
  }

  if (await areSameDirectory(options.primaryBackupDir, options.extraBackupDir)) {
    return {
      destinationPath: null,
      errorMessage: 'Extra backup location matches the main backup location.',
      status: 'skipped_same_directory'
    };
  }

  let tempPath = '';
  let destinationPath = '';
  let renamed = false;
  try {
    assertBackupDirectoryPath(options.extraBackupDir, true);
    await fs.mkdir(options.extraBackupDir, { recursive: true });
    destinationPath = path.join(options.extraBackupDir, path.basename(options.sourcePath));
    tempPath = path.join(options.extraBackupDir, `.foliole-extra-backup-${randomUUID()}.tmp`);
    await fs.copyFile(options.sourcePath, tempPath);
    await disposeExistingBackup(destinationPath, options.disposeFile);
    await fs.rename(tempPath, destinationPath);
    renamed = true;
    await pruneExtraBackups(options.extraBackupDir, options.maxCount, options.disposeFile);
    return { destinationPath, errorMessage: null, status: 'copied' };
  } catch (error) {
    if (renamed) {
      // The copy itself is in place; only tidying the location failed.
      return { destinationPath, errorMessage: null, reason: 'cleanup_failed', status: 'copied' };
    }
    return {
      destinationPath: null,
      errorMessage: error instanceof Error ? error.message : String(error),
      reason: classifyExtraBackupFailure(error),
      status: 'failed'
    };
  } finally {
    if (tempPath) {
      await fs.rm(tempPath, { force: true });
    }
  }
}

export function classifyExtraBackupFailure(error: unknown): NativeExtraBackupProblem {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return 'permission';
  if (code === 'ENOSPC' || code === 'EDQUOT') return 'no_space';
  if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'EIO' || code === 'ENXIO' || code === 'ENODEV' ||
      code === 'EHOSTUNREACH' || code === 'ENETUNREACH' || code === 'EEXIST') return 'unavailable';
  return 'failed';
}

async function disposeExistingBackup(
  filePath: string,
  disposeFile: CopyExtraBackupOptions['disposeFile']
) {
  try {
    await fs.access(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  await disposeFile(filePath);
}

async function pruneExtraBackups(
  directoryPath: string,
  maxCount: number,
  disposeFile: CopyExtraBackupOptions['disposeFile']
) {
  const entries = await listManagedDatabaseBackups(directoryPath);
  await Promise.all(entries.slice(Math.max(1, maxCount)).map((entry) => disposeFile(entry.filePath)));
}

async function areSameDirectory(left: string, right: string) {
  const normalizedLeft = normalizeDirectoryForCompare(left);
  const normalizedRight = normalizeDirectoryForCompare(right);
  if (normalizedLeft === normalizedRight) {
    return true;
  }
  const [leftRealPath, rightRealPath] = await Promise.all([safeRealPath(left), safeRealPath(right)]);
  return Boolean(leftRealPath && rightRealPath && normalizeDirectoryForCompare(leftRealPath) === normalizeDirectoryForCompare(rightRealPath));
}

function normalizeDirectoryForCompare(directoryPath: string) {
  return path.resolve(directoryPath).toLowerCase();
}

async function safeRealPath(directoryPath: string) {
  try {
    return await fs.realpath(directoryPath);
  } catch {
    return null;
  }
}
