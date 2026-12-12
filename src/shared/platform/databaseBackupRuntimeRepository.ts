import type { BackupRestoreSyncChoice } from '../../../lib/platform/backupRestoreSyncContract';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type {
  NativeBackupSettings,
  NativeDatabaseCompactionResult,
  NativeDatabaseSpaceStatus,
  NativeBackupRetentionStatus,
  NativeExportSourceDispositionResult,
  NativeImportSourceDispositionResult,
  NativeSourceDispositionRestoreResult,
  NativeSourceDispositionSummary,
  NativeSqliteBackupResult,
  NativeSqliteRestoreResult
} from '../../../lib/platform/nativeContract';
import type { NativeLibraryMergeArgs } from '../../../lib/platform/nativeLibraryMergeContract';

import { getElectronAPI } from './electronApi';
import { getRuntimeInvoke } from './runtimeInvoke';

export type RuntimeBackupSettings = NativeBackupSettings;
export type RuntimeBackupRetentionStatus = NativeBackupRetentionStatus;
export type RuntimeExportSourceDispositionResult = NativeExportSourceDispositionResult;
export type RuntimeImportSourceDispositionResult = NativeImportSourceDispositionResult;
export type RuntimeSourceDispositionRestoreResult = NativeSourceDispositionRestoreResult;
export type RuntimeSourceDispositionSummary = NativeSourceDispositionSummary;
export type RuntimeSqliteBackupResult = NativeSqliteBackupResult;
export type RuntimeSqliteRestoreResult = NativeSqliteRestoreResult;
export type RuntimeDatabaseCompactionResult = NativeDatabaseCompactionResult;
export type RuntimeDatabaseSpaceStatus = NativeDatabaseSpaceStatus;

export function hasDatabaseBackupRuntimeRepository() {
  return Boolean(getRuntimeInvoke());
}

export async function loadDatabaseBackupSettingsFromRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.loadBackupSettings);
}

export async function loadBackupRetentionStatusFromRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.loadBackupRetentionStatus);
}

export async function retryExtraBackupCopyInRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.retryExtraBackupCopy);
}

export async function saveDatabaseBackupSettingsToRuntime(settings: RuntimeBackupSettings): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.saveBackupSettings, { settings });
}

export async function listDatabaseBackupsFromRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.listSqliteBackups);
}

export async function createDatabaseBackupInRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.backupSqliteDatabase, {});
}

export async function restoreDatabaseBackupInRuntime(sourcePath: string, choice?: BackupRestoreSyncChoice): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.restoreSqliteDatabase, { sourcePath, ...(choice ? { choice } : {}) });
}

export async function loadDatabaseSpaceStatusFromRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  return runtimeInvoke ? runtimeInvoke(NATIVE_COMMANDS.loadDatabaseSpaceStatus) : null;
}

export async function compactDatabaseInRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  return runtimeInvoke ? runtimeInvoke(NATIVE_COMMANDS.compactSqliteDatabase) : null;
}

export async function loadSourceDispositionSummaryFromRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.loadSourceDispositionSummary);
}

export async function exportSourceDispositionsInRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.exportSourceDispositions);
}

export async function importSourceDispositionsInRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.importSourceDispositions);
}

export async function restoreSourceDispositionsInRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.restoreSourceDispositions);
}

export async function resetSourceDispositionsInRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  return runtimeInvoke(NATIVE_COMMANDS.resetSourceDispositions);
}

export async function inspectBackupRestoreSyncInRuntime(sourcePath: string) {
  const invoke = getRuntimeInvoke();
  if (!invoke) throw new Error('backup_restore_runtime_unavailable');
  return invoke(NATIVE_COMMANDS.inspectBackupRestoreSync, { sourcePath });
}

export function subscribeDatabaseBackupsChanged(handler: () => void) {
  return getElectronAPI()?.onDatabaseBackupsChanged?.(handler) ?? (() => undefined);
}

export async function pickLibraryMergeSourceInRuntime(): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  return runtimeInvoke ? runtimeInvoke(NATIVE_COMMANDS.pickLibraryMergeSource) : null;
}

export async function pickLibraryMergeAttachmentsInRuntime(defaultPath: string | null): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  return runtimeInvoke ? runtimeInvoke(NATIVE_COMMANDS.pickLibraryMergeAttachments, { defaultPath }) : null;
}

export async function mergeLibraryInRuntime(args: NativeLibraryMergeArgs): Promise<unknown | null> {
  const runtimeInvoke = getRuntimeInvoke();
  return runtimeInvoke ? runtimeInvoke(NATIVE_COMMANDS.mergeLibrary, args) : null;
}
