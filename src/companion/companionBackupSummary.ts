import type { CompanionFolderBackupState } from '../../lib/platform/companionFolderBackupContract';
import type { useTranslation } from '../shared/localization/LocalizationProvider';
import { isCompanionFolderBackupDirectoryFailure, isCompanionFolderBackupOtherBackup } from '../shared/platform/companion/folderBackup/companionFolderBackupDirectoryFailure';
import { describeCompanionFolderBackupFailure } from '../shared/platform/companion/folderBackup/companionFolderBackupFailure';

const failureTitles = {
  library: 'companion.settings.storage.backupLibraryFailedReason',
  attachments: 'companion.settings.storage.backupAttachmentsFailedReason'
} as const;

function failureSummary(message: string, t: ReturnType<typeof useTranslation>) {
  const { stage, reason, code } = describeCompanionFolderBackupFailure(message);
  return t(stage ? failureTitles[stage] : 'companion.settings.storage.backupFailedReason',
    { reason: t(`companion.settings.storage.backupReason.${reason}`), code });
}

export function companionBackupSummary(state: CompanionFolderBackupState | null, automatic: boolean | null,
  error: string | null, t: ReturnType<typeof useTranslation>) {
  const failure = error || state?.errorMessage;
  if (isCompanionFolderBackupOtherBackup(failure)) return t('companion.settings.storage.backupReplaceTitle');
  if (failure) return failureSummary(failure, t);
  if (state?.phase === 'failed') return t('companion.settings.storage.backupFailed');
  if (!state) return t('companion.settings.storage.backupLoading');
  if (!state.configured) return t('companion.settings.storage.backupNotConfigured');
  if (state.pendingItems == null) return t('companion.settings.storage.backupNotStarted');
  if (automatic === null && state.pendingItems > 0) return t('companion.settings.storage.backupLoading');
  if (state.pendingItems === 0) return t('companion.settings.storage.backupComplete');
  return t(automatic ? 'companion.settings.storage.backupPendingAutomatic' : 'companion.settings.storage.backupPendingManual', { count: state.pendingItems });
}

/** Only a missing or unusable folder needs choosing again; any other failure retries the same folder. */
export function companionBackupNeedsFolder(state: CompanionFolderBackupState | null, error: string | null) {
  const failed = Boolean(error || state?.errorMessage || state?.phase === 'failed');
  return failed && (!state?.configured || isCompanionFolderBackupDirectoryFailure(error || state?.errorMessage));
}
