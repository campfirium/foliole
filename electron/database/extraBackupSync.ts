import { promises as fs } from 'node:fs';

import type { NativeExtraBackupProblem, NativeExtraBackupStatus } from '../../lib/platform/nativeBackupContract.js';
import { notifyDatabaseBackupsChanged } from '../ipc/databaseBackupsChangedEvents.js';

import { listManagedDatabaseBackups } from './backupCatalog.js';
import { moveManagedBackupToTrash } from './backupFileDisposition.js';
import { loadBackupSettings, resolveManagedBackupDirectory } from './backupSettings.js';
import { runWithDatabaseConnectionOwner, openDatabaseConnection } from './connection.js';
import { copyExtraBackup, type ExtraBackupCopyResult } from './extraBackupCopies.js';
import { extraBackupStateKey, loadExtraBackupStatus, readExtraBackupEntry, updateExtraBackupEntry } from './extraBackupState.js';

interface ExtraCopyContext {
  databasePath: string;
  extraBackupDir: string;
  maxCount: number;
  primaryBackupDir: string;
}

let queue: Promise<unknown> = Promise.resolve();

/** Manual and automatic requests run one at a time so an older outcome cannot overwrite a newer one. */
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

async function loadContext(): Promise<ExtraCopyContext> {
  return runWithDatabaseConnectionOwner(() => {
    const settings = loadBackupSettings();
    return {
      databasePath: openDatabaseConnection().dbPath,
      extraBackupDir: settings.extra_backup_dir,
      maxCount: settings.extra_backup_max_count,
      primaryBackupDir: resolveManagedBackupDirectory(settings)
    };
  });
}

function problemOf(result: ExtraBackupCopyResult): NativeExtraBackupProblem | null {
  if (result.status === 'skipped_same_directory') return 'same_directory';
  if (result.status === 'failed') return result.reason ?? 'failed';
  if (result.status === 'copied') return result.reason ?? null;
  return null;
}

async function copyAndRecord(context: ExtraCopyContext, sourcePath: string): Promise<ExtraBackupCopyResult> {
  const key = extraBackupStateKey(context.databasePath, context.extraBackupDir);
  const sourceUpdatedAt = (await fs.stat(sourcePath).catch(() => null))?.mtime.toISOString() ?? new Date(0).toISOString();
  const pendingWritten = await updateExtraBackupEntry(key, (entry) => ({
    ...entry,
    pending: { fileName: sourcePath.split(/[\\/]/u).pop() ?? '', recordedAt: new Date().toISOString(), sourcePath, sourceUpdatedAt }
  }));
  const result = await copyExtraBackup({
    disposeFile: moveManagedBackupToTrash,
    extraBackupDir: context.extraBackupDir,
    maxCount: context.maxCount,
    primaryBackupDir: context.primaryBackupDir,
    sourcePath
  });
  // The location may have been switched while copying; the old result then belongs to nothing.
  const current = await loadContext().catch(() => null);
  if (current && extraBackupStateKey(current.databasePath, current.extraBackupDir) === key) {
    const problem = problemOf(result);
    const recorded = await updateExtraBackupEntry(key, (entry) => ({
      lastSuccessAt: result.status === 'copied' ? new Date().toISOString() : entry.lastSuccessAt,
      // A same-directory skip has nothing to retry; every other failure keeps the copy pending.
      pending: result.status === 'failed' ? entry.pending : null,
      problem: problem ?? (pendingWritten ? null : 'state_unconfirmed')
    }));
    if (!recorded || !pendingWritten) {
      console.warn('[backup] extra backup state could not be confirmed');
    }
    notifyDatabaseBackupsChanged();
  }
  return result;
}

/** Copies a freshly created primary backup into the extra location and records the outcome. */
export function copyBackupToExtraLocation(sourcePath: string, context?: ExtraCopyContext) {
  return serialized(async () => {
    const resolved = context ?? await loadContext();
    if (!resolved.extraBackupDir) return copyExtraBackup({ ...resolved, disposeFile: moveManagedBackupToTrash, sourcePath });
    return copyAndRecord(resolved, sourcePath);
  });
}

/** Retries the copy that is still pending for the configured location, at most once per call. */
export function retryPendingExtraBackup(): Promise<ExtraBackupCopyResult | null> {
  return serialized(async () => {
    const context = await loadContext();
    if (!context.extraBackupDir) return null;
    const key = extraBackupStateKey(context.databasePath, context.extraBackupDir);
    const { pending } = await readExtraBackupEntry(key);
    if (!pending) return null;
    // Only the newest ordinary backup is worth copying; older pending ones are superseded.
    const entries = await listManagedDatabaseBackups(context.primaryBackupDir);
    const latest = entries.find((entry) => entry.kind === 'automatic' || entry.kind === 'manual');
    const pendingStillThere = await fs.access(pending.sourcePath).then(() => true, () => false);
    const candidate = latest && new Date(latest.updatedAt).getTime() >= new Date(pending.sourceUpdatedAt).getTime()
      ? latest.filePath
      : pendingStillThere ? pending.sourcePath : null;
    if (!candidate) {
      await updateExtraBackupEntry(key, (entry) => ({ ...entry, pending: null, problem: 'source_missing' }));
      notifyDatabaseBackupsChanged();
      return null;
    }
    return copyAndRecord(context, candidate);
  });
}

export async function loadCurrentExtraBackupStatus(): Promise<NativeExtraBackupStatus> {
  const context = await loadContext();
  return loadExtraBackupStatus(context.databasePath, context.extraBackupDir);
}

/** Settings-page retry: one attempt, then the refreshed status for the configured location. */
export async function retryExtraBackupCopyNow(): Promise<NativeExtraBackupStatus> {
  await retryPendingExtraBackup();
  return loadCurrentExtraBackupStatus();
}
