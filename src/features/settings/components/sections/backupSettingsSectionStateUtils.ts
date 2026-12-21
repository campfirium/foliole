import type { BackupRestoreSyncChoice } from '../../../../../lib/platform/backupRestoreSyncContract';
import type { RuntimeSourceDispositionSummary } from '../../../../shared/platform/settingsRuntimeRepository';
import type { WorkspaceRestoreCompletion } from '../../../../store/workspaceRestoreSession';
import {
  createDatabaseBackup,
  exportSourceDispositions,
  importSourceDispositions,
  loadSourceDispositionSummary,
  resetSourceDispositions,
  restoreDatabaseBackup,
  restoreSourceDispositions,
  type DatabaseBackupEntry
} from '../../model/databaseBackups';
import {
  saveDatabaseBackupSettings,
  type DatabaseBackupSettings
} from '../../model/databaseBackupSettings';

import { getBackupFileName } from './backupSettingsSectionParts';

function parseInteger(value: string, fallback: number) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}

function parseGigabytes(value: string, fallbackBytes: number) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 1024 * 1024 * 1024) : fallbackBytes;
}

export function updateDraftValue(
  currentDraft: DatabaseBackupSettings,
  field: keyof DatabaseBackupSettings,
  value: string
) {
  if (field === 'total_size_limit_bytes') {
    return { ...currentDraft, total_size_limit_bytes: parseGigabytes(value, currentDraft.total_size_limit_bytes) };
  }
  const fallback = currentDraft[field];
  return { ...currentDraft, [field]: parseInteger(value, typeof fallback === 'number' ? fallback : 0) };
}

export async function persistBackupSettings(args: {
  nextSettings: DatabaseBackupSettings;
  refreshBackups?: boolean;
  refreshBackupsList: () => Promise<void>;
  saveRequestIdRef: { current: number };
  setDraft: (value: DatabaseBackupSettings) => void;
  setIsSavingSettings: (value: boolean) => void;
  setSettings: (value: DatabaseBackupSettings) => void;
  setStatusMessage: (value: string) => void;
}) {
  args.setDraft(args.nextSettings);
  args.setStatusMessage('');
  args.setIsSavingSettings(true);
  const requestId = ++args.saveRequestIdRef.current;
  try {
    const savedSettings = await saveDatabaseBackupSettings(args.nextSettings);
    if (requestId !== args.saveRequestIdRef.current) return;
    args.setSettings(savedSettings);
    args.setDraft(savedSettings);
    if (args.refreshBackups) {
      await args.refreshBackupsList();
    }
  } catch (error) {
    if (requestId === args.saveRequestIdRef.current) {
      const message = error instanceof Error ? error.message : 'Could not save backup settings.';
      args.setStatusMessage(message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/u, ''));
    }
  } finally {
    if (requestId === args.saveRequestIdRef.current) {
      args.setIsSavingSettings(false);
    }
  }
}

export async function runCreateBackup(
  refreshBackups: () => Promise<void>,
  setIsCreatingBackup: (value: boolean) => void,
  setStatusMessage: (value: string) => void
) {
  setStatusMessage('');
  setIsCreatingBackup(true);
  const result = await createDatabaseBackup();
  if (!result) {
    setStatusMessage('Backup creation failed: Desktop runtime unavailable.');
    setIsCreatingBackup(false);
    return;
  }
  if (!result.ok) {
    setStatusMessage(`Backup creation failed: ${result.errorMessage}`);
    setIsCreatingBackup(false);
    return;
  }
  const cleanup = result.value.sidecarCleanup ?? { deletedCount: 0, failedCount: 0, releasedBytes: 0 };
  const sidecarMessage = cleanup.deletedCount > 0
    ? ` Removed ${cleanup.deletedCount} orphaned database files (${cleanup.releasedBytes} bytes).`
    : cleanup.failedCount > 0
      ? ` ${cleanup.failedCount} orphaned database files could not be removed.`
      : '';
  await refreshBackups();
  const backupName = getBackupFileName(result.value.destinationPath);
  const extraStatus = result.value.extraBackup;
  if (extraStatus.status === 'failed') {
    setStatusMessage(`Backup created: ${backupName}. Extra copy failed: ${extraStatus.errorMessage}${sidecarMessage}`);
    setIsCreatingBackup(false);
    return;
  }
  if (extraStatus.status === 'skipped_same_directory') {
    setStatusMessage(`Backup created: ${backupName}. Extra copy skipped because it uses the main backup location.${sidecarMessage}`);
    setIsCreatingBackup(false);
    return;
  }
  if (extraStatus.status === 'copied') {
    setStatusMessage(`Backup created: ${backupName}. Extra copy created.${sidecarMessage}`);
    setIsCreatingBackup(false);
    return;
  }
  setStatusMessage(`Backup created: ${backupName}.${sidecarMessage}`);
  setIsCreatingBackup(false);
}

export async function runRestoreBackup(
  entry: DatabaseBackupEntry,
  setRestoringPath: (value: string) => void,
  setStatusMessage: (value: string) => void,
  onRestored: (completion: WorkspaceRestoreCompletion) => Promise<void>,
  onFailed: () => void = () => undefined,
  choice?: BackupRestoreSyncChoice
) {
  setStatusMessage('');
  setRestoringPath(entry.filePath);
  const result = await restoreDatabaseBackup(entry.filePath, choice);
  if (!result) {
    onFailed();
    setStatusMessage('Backup restore failed: Desktop runtime unavailable.');
    setRestoringPath('');
    return;
  }
  if (!result.ok) {
    onFailed();
    setStatusMessage(`Backup restore failed: ${result.errorMessage}`);
    setRestoringPath('');
    return;
  }
  try {
    await onRestored({ fileName: entry.fileName, attachmentNotice: result.value.attachmentNotice ?? null });
    setRestoringPath('');
  } catch {
    setStatusMessage('The backup was restored, but Foliole could not reload the library. Restart Foliole before making more changes.');
  }
}

export async function runRestoreSourceDispositions(args: {
  setIsRestoringSourceStates: (value: boolean) => void;
  setSourceDispositionSummary: (value: RuntimeSourceDispositionSummary) => void;
  setSourceStateStatusMessage: (value: string) => void;
}) {
  args.setIsRestoringSourceStates(true);
  const result = await restoreSourceDispositions();
  if (!result) {
    args.setSourceStateStatusMessage('Saved source topic handling is available in the desktop app.');
  } else if (result.ok && 'dismissedCount' in result.value) {
    const total = result.value.dismissedCount + result.value.trashedCount;
    args.setSourceStateStatusMessage(`Re-applied ${result.value.dismissedCount} dismissed and ${result.value.trashedCount} deleted source topic ${total === 1 ? 'state' : 'states'}.`);
  } else if (!result.ok) {
    args.setSourceStateStatusMessage(result.errorMessage);
  }
  args.setSourceDispositionSummary(await loadSourceDispositionSummary());
  args.setIsRestoringSourceStates(false);
}

export async function runExportSourceDispositions(args: {
  setIsExportingSourceStates: (value: boolean) => void;
  setSourceStateStatusMessage: (value: string) => void;
}) {
  args.setIsExportingSourceStates(true);
  const result = await exportSourceDispositions();
  if (!result) {
    args.setSourceStateStatusMessage('Saved source topic handling export is available in the desktop app.');
  } else if (result.ok && 'entryCount' in result.value) {
    if (result.value.status === 'saved') {
      args.setSourceStateStatusMessage(`Exported ${result.value.entryCount} saved source topic ${result.value.entryCount === 1 ? 'entry' : 'entries'}.`);
    } else if (result.value.status === 'save_failed') {
      args.setSourceStateStatusMessage('Could not export saved source topic handling.');
    }
  } else if (!result.ok) {
    args.setSourceStateStatusMessage(result.errorMessage);
  }
  args.setIsExportingSourceStates(false);
}

export async function runImportSourceDispositions(args: {
  setIsImportingSourceStates: (value: boolean) => void;
  setSourceDispositionSummary: (value: RuntimeSourceDispositionSummary) => void;
  setSourceStateStatusMessage: (value: string) => void;
}) {
  args.setIsImportingSourceStates(true);
  const result = await importSourceDispositions();
  if (!result) {
    args.setSourceStateStatusMessage('Saved source topic handling import is available in the desktop app.');
  } else if (result.ok && 'importedCount' in result.value) {
    if (result.value.status === 'imported') {
      args.setSourceDispositionSummary(result.value.summary);
      const appliedCount = result.value.appliedDismissedCount + result.value.appliedDeletedCount;
      args.setSourceStateStatusMessage(`Imported ${result.value.importedCount} saved source topic ${result.value.importedCount === 1 ? 'entry' : 'entries'} and applied ${appliedCount}.`);
    } else if (result.value.status === 'invalid_file') {
      args.setSourceStateStatusMessage('Could not import saved source topic handling from this file.');
    } else if (result.value.status === 'read_failed') {
      args.setSourceStateStatusMessage('Could not read the selected source topic handling file.');
    }
  } else if (!result.ok) {
    args.setSourceStateStatusMessage(result.errorMessage);
  }
  args.setIsImportingSourceStates(false);
}

export async function runResetSourceDispositions(args: {
  setIsResettingSourceStates: (value: boolean) => void;
  setSourceDispositionSummary: (value: RuntimeSourceDispositionSummary) => void;
  setSourceStateStatusMessage: (value: string) => void;
}) {
  args.setIsResettingSourceStates(true);
  const result = await resetSourceDispositions();
  if (!result) {
    args.setSourceStateStatusMessage('Saved source topic handling is available in the desktop app.');
  } else if (result.ok && 'recordCount' in result.value) {
    args.setSourceDispositionSummary(result.value);
    args.setSourceStateStatusMessage('Cleared saved source topic handling.');
  } else if (!result.ok) {
    args.setSourceStateStatusMessage(result.errorMessage);
    args.setSourceDispositionSummary(await loadSourceDispositionSummary());
  }
  args.setIsResettingSourceStates(false);
}
