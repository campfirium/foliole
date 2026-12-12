import { useCallback, useEffect, useRef, useState } from 'react';

import { subscribeDatabaseBackupsChanged } from '../../../../shared/platform/databaseBackupRuntimeRepository';
import { useRuntimeAvailability } from '../../../../shared/platform/runtimeAvailability';
import type { RuntimeSourceDispositionSummary } from '../../../../shared/platform/settingsRuntimeRepository';
import {
  areDatabaseBackupActionsAvailable,
  listDatabaseBackups,
  loadBackupRetentionStatus,
  retryExtraBackupCopy,
  type DatabaseBackupRetentionStatus,
  type DatabaseBackupEntry
} from '../../model/databaseBackups';
import type { DatabaseBackupSettings } from '../../model/databaseBackupSettings';

import { useDefaultBackupPath, useInitialBackupData } from './backupSettingsSectionLoadHooks';
import { useBackupActionHandlers } from './useBackupSettingsSectionActions';

const EMPTY_RETENTION_STATUS: DatabaseBackupRetentionStatus = {
  extraCopy: { configured: false, lastSuccessAt: null, pending: false, problem: null },
  counts: { hourly: 0, daily: 0, weekly: 0, monthly: 0 },
  lastCleanup: null,
  safetyCount: 0,
  totalSizeBytes: 0
};

async function refreshBackupState(
  setBackups: (value: DatabaseBackupEntry[]) => void,
  setRetentionStatus: (value: DatabaseBackupRetentionStatus) => void
) {
  const [backups, retentionStatus] = await Promise.all([
    listDatabaseBackups(),
    loadBackupRetentionStatus()
  ]);
  setBackups(backups);
  setRetentionStatus(retentionStatus);
}

function useRetentionStatusState() {
  const [retentionStatus, setRetentionStatus] = useState(EMPTY_RETENTION_STATUS);
  return { retentionStatus, setRetentionStatus };
}

function useReloadState() {
  const [reloadKey, setReloadKey] = useState(0);
  return { reloadKey, retryInitialLoad: () => setReloadKey((value) => value + 1) };
}

function useBackupStateStore() {
  const [settings, setSettings] = useState<DatabaseBackupSettings | null>(null);
  const [draft, setDraft] = useState<DatabaseBackupSettings | null>(null);
  const [backups, setBackups] = useState<DatabaseBackupEntry[]>([]);
  const retention = useRetentionStatusState();
  const [defaultBackupPath, setDefaultBackupPath] = useState('Main folder/Backups');
  const [isLoadingBackups, setIsLoadingBackups] = useState(true);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [isExportingSourceStates, setIsExportingSourceStates] = useState(false);
  const [isImportingSourceStates, setIsImportingSourceStates] = useState(false);
  const [isResettingSourceStates, setIsResettingSourceStates] = useState(false);
  const [restoringPath, setRestoringPath] = useState('');
  const [sourceDispositionSummary, setSourceDispositionSummary] = useState<RuntimeSourceDispositionSummary>({ recordCount: 0, sizeBytes: 0 });
  const [sourceStateStatusMessage, setSourceStateStatusMessage] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState('');
  const [extraPathErrorMessage, setExtraPathErrorMessage] = useState('');
  const [isRetryingExtraCopy, setIsRetryingExtraCopy] = useState(false);
  const [pathErrorMessage, setPathErrorMessage] = useState('');
  return {
    backups,
    ...retention,
    draft,
    defaultBackupPath,
    extraPathErrorMessage,
    isCreatingBackup,
    isExportingSourceStates,
    isImportingSourceStates,
    isLoadingBackups,
    isResettingSourceStates,
    isRetryingExtraCopy,
    isSavingSettings,
    loadErrorMessage,
    pathErrorMessage,
    restoringPath,
    setBackups,
    setDefaultBackupPath,
    setDraft,
    setExtraPathErrorMessage,
    setIsCreatingBackup,
    setIsExportingSourceStates,
    setIsImportingSourceStates,
    setIsLoadingBackups,
    setIsResettingSourceStates,
    setIsRetryingExtraCopy,
    setIsSavingSettings,
    setLoadErrorMessage,
    setPathErrorMessage,
    setRestoringPath,
    setSettings,
    setSourceDispositionSummary,
    setSourceStateStatusMessage,
    setStatusMessage,
    settings,
    sourceDispositionSummary,
    sourceStateStatusMessage,
    statusMessage
  };
}

function useBackupListUpdates(isDesktopRuntime: boolean, state: ReturnType<typeof useBackupStateStore>) {
  const { setBackups, setRetentionStatus, setStatusMessage } = state;
  const refreshBackups = useCallback(() => refreshBackupState(setBackups, setRetentionStatus),
    [setBackups, setRetentionStatus]);
  useEffect(() => {
    if (!isDesktopRuntime) return;
    return subscribeDatabaseBackupsChanged(() => {
      void refreshBackups().catch(() => setStatusMessage('Could not refresh backups.'));
    });
  }, [isDesktopRuntime, refreshBackups, setStatusMessage]);
  return refreshBackups;
}

function useExtraCopyRetry(state: ReturnType<typeof useBackupStateStore>, refreshBackups: () => Promise<void>) {
  const { setIsRetryingExtraCopy, setStatusMessage } = state;
  return useCallback(async () => {
    setIsRetryingExtraCopy(true);
    try {
      await retryExtraBackupCopy();
      await refreshBackups();
    } catch {
      setStatusMessage('Could not retry the extra copy.');
    } finally {
      setIsRetryingExtraCopy(false);
    }
  }, [refreshBackups, setIsRetryingExtraCopy, setStatusMessage]);
}

export function useBackupSettingsSectionState() {
  const isDesktopRuntime = useRuntimeAvailability(areDatabaseBackupActionsAvailable);
  const state = useBackupStateStore();
  const saveRequestIdRef = useRef(0);
  const reload = useReloadState();
  useInitialBackupData(
    isDesktopRuntime,
    reload.reloadKey,
    state.setBackups,
    state.setRetentionStatus,
    state.setSourceDispositionSummary,
    state.setDraft,
    state.setIsLoadingBackups,
    state.setLoadErrorMessage,
    state.setSettings
  );
  useDefaultBackupPath(isDesktopRuntime, state.setDefaultBackupPath);
  const refreshBackups = useBackupListUpdates(isDesktopRuntime, state);
  const actions = useBackupActionHandlers({
    draft: state.draft,
    refreshBackups,
    saveRequestIdRef,
    setDraft: state.setDraft,
    setExtraPathErrorMessage: state.setExtraPathErrorMessage,
    setIsCreatingBackup: state.setIsCreatingBackup,
    setIsExportingSourceStates: state.setIsExportingSourceStates,
    setIsImportingSourceStates: state.setIsImportingSourceStates,
    setIsSavingSettings: state.setIsSavingSettings,
    setPathErrorMessage: state.setPathErrorMessage,
    setRestoringPath: state.setRestoringPath,
    setSettings: state.setSettings,
    setSourceDispositionSummary: state.setSourceDispositionSummary,
    setIsResettingSourceStates: state.setIsResettingSourceStates,
    setSourceStateStatusMessage: state.setSourceStateStatusMessage,
    setStatusMessage: state.setStatusMessage
  });
  return {
    activeDraft: state.draft ?? state.settings,
    ...actions,
    backups: state.backups,
    retentionStatus: state.retentionStatus,
    defaultBackupPath: state.defaultBackupPath,
    extraPathErrorMessage: state.extraPathErrorMessage,
    isCreatingBackup: state.isCreatingBackup,
    isDesktopRuntime,
    isExportingSourceStates: state.isExportingSourceStates,
    isImportingSourceStates: state.isImportingSourceStates,
    isLoadingBackups: state.isLoadingBackups,
    isResettingSourceStates: state.isResettingSourceStates,
    isRetryingExtraCopy: state.isRetryingExtraCopy, handleRetryExtraCopy: useExtraCopyRetry(state, refreshBackups),
    loadErrorMessage: state.loadErrorMessage,
    pathErrorMessage: state.pathErrorMessage,
    retryInitialLoad: reload.retryInitialLoad,
    refreshBackups: async () => state.setBackups(await listDatabaseBackups()),
    restoringPath: state.restoringPath,
    sourceDispositionSummary: state.sourceDispositionSummary,
    sourceStateStatusMessage: state.sourceStateStatusMessage,
    statusMessage: state.statusMessage
  };
}
