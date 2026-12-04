import { useEffect, useRef, useState } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import {
  createDraftExternalSourceFolder,
  disconnectExternalSourceSettingsFolder,
  invalidateExternalSourceSettingsFoldersCache,
  loadExternalSourceSettingsFolders,
  rebuildExternalSourceSettingsIndex,
  saveExternalSourceSettingsFolders,
  selectExternalSourceSettingsFolderPath,
  subscribeExternalSourceSettingsFolders,
  type ExternalSourceSettingsFolder,
  type ExternalSourceSettingsFolderPatch
} from '../../../shared/platform/externalSourceSettingsRepository';

import { reconnectExternalSearchFolder } from './externalSearchFolderReconnect';
import { mergeExternalFolderScanState, serializeEditableExternalFolders } from './externalSearchFolderSerialization';
import { removeExternalSource } from './externalSourceManagement';

type SetFolders = (
  value: ExternalSourceSettingsFolder[] | ((current: ExternalSourceSettingsFolder[]) => ExternalSourceSettingsFolder[])
) => void;

export function useExternalSearchFolders() {
  const t = useTranslation();
  const [folders, setFolders] = useState<ExternalSourceSettingsFolder[]>([]);
  const [isDesktopRuntime, setIsDesktopRuntime] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadKey, setLoadKey] = useState(0);
  const lastSavedSnapshotRef = useRef('[]');

  useLoadExternalSearchFolders(loadKey, setError, setFolders, setIsDesktopRuntime, setIsLoading, lastSavedSnapshotRef, t);
  usePersistExternalSearchFolders(folders, isDesktopRuntime, lastSavedSnapshotRef, setError, setFeedback, setFolders, setIsSaving, t);
  useEffect(() => subscribeExternalSourceSettingsFolders(
    (latest) => setFolders((current) => mergeExternalFolderScanState(current, latest))
  ), []);

  function updateFolder(folderId: string, update: (current: ExternalSourceSettingsFolder) => ExternalSourceSettingsFolder) {
    setFolders((current) => current.map((folder) => (folder.id === folderId ? update(folder) : folder)));
  }

  return {
    externalSearchError: error,
    externalSearchFolders: folders,
    externalSearchFeedback: feedback,
    isDesktopRuntime,
    isLoadingExternalSearchFolders: isLoading,
    isSavingExternalSearchFolders: isSaving,
    onAddExternalSearchFolder: () => void addExternalSearchFolder(setError, setFeedback, setFolders),
    onChooseExternalAttachmentRoot: (folderId: string) => void chooseExternalAttachmentRoot(folderId, updateFolder),
    onChooseExternalSearchFolder: (folderId: string) => void chooseExternalSearchFolder(folderId, updateFolder),
    onDisconnectExternalSearchFolder: (folderId: string) => void disconnectExternalSourceSettingsFolder(folderId)
      .then((next) => { if (next) setFolders(next); }),
    onReconnectExternalSearchFolder: (folderId: string) => void reconnectExternalSearchFolder(folderId, setFolders, t),
    onRebuildExternalSearchIndex: (folderId?: string) =>
      void rebuildExternalSearchFolders(folderId, setError, setFeedback, setFolders, t),
    onRemoveExternalSearchFolder: (folderId: string) => {
      const folder = folders.find((item) => item.id === folderId);
      if (folder?.sourceRef) {
        void removeExternalSource(folder.sourceRef, () => {
          invalidateExternalSourceSettingsFoldersCache();
          setLoadKey((value) => value + 1);
        }, t)
          .catch((nextError) => setError(nextError instanceof Error ? nextError.message : t('settings.externalSources.error.save')));
      }
    },
    onRetryLoadExternalSearchFolders: () => setLoadKey((value) => value + 1),
    onUpdateExternalSearchFolder: (folderId: string, patch: ExternalSourceSettingsFolderPatch) =>
      updateFolder(folderId, (current) => ({
        ...current,
        ...patch
      }))
  };
}

function useLoadExternalSearchFolders(
  loadKey: number,
  setError: (value: string | null) => void,
  setFolders: (value: ExternalSourceSettingsFolder[]) => void,
  setIsDesktopRuntime: (value: boolean) => void,
  setIsLoading: (value: boolean) => void,
  lastSavedSnapshotRef: { current: string },
  t: ReturnType<typeof useTranslation>
) {
  useEffect(() => {
    let alive = true;
    setError(null);
    setIsLoading(true);
    invalidateExternalSourceSettingsFoldersCache();
    loadExternalSourceSettingsFolders()
      .then((loaded) => {
        if (!alive || loaded === null) return;
        setIsDesktopRuntime(true);
        lastSavedSnapshotRef.current = serializeEditableExternalFolders(loaded);
        setFolders(loaded);
      })
      .catch((nextError) => {
        if (!alive) return;
        setError(nextError instanceof Error ? nextError.message : t('settings.externalSources.error.load'));
      })
      .finally(() => {
        if (alive) {
          setIsLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [lastSavedSnapshotRef, loadKey, setError, setFolders, setIsDesktopRuntime, setIsLoading, t]);
}

function usePersistExternalSearchFolders(
  folders: ExternalSourceSettingsFolder[],
  isDesktopRuntime: boolean,
  lastSavedSnapshotRef: { current: string },
  setError: (value: string | null) => void,
  setFeedback: (value: string | null) => void,
  setFolders: SetFolders,
  setIsSaving: (value: boolean) => void,
  t: ReturnType<typeof useTranslation>
) {
  useEffect(() => {
    if (!isDesktopRuntime) return;
    const nextSnapshot = serializeEditableExternalFolders(folders);
    if (nextSnapshot === lastSavedSnapshotRef.current) return;
    const timer = window.setTimeout(() => {
      void persistExternalSearchFolders(
        folders,
        nextSnapshot,
        lastSavedSnapshotRef,
        setError,
        setFeedback,
        setFolders,
        setIsSaving,
        t
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [folders, isDesktopRuntime, lastSavedSnapshotRef, setError, setFeedback, setFolders, setIsSaving, t]);
}

async function addExternalSearchFolder(
  setError: (value: string | null) => void,
  setFeedback: (value: string | null) => void,
  setFolders: (value: (current: ExternalSourceSettingsFolder[]) => ExternalSourceSettingsFolder[]) => void
) {
  try {
    const selectedPath = await selectExternalSourceSettingsFolderPath();
    if (!selectedPath) return;
    setFolders((current) => [...current, createDraftExternalSourceFolder(selectedPath)]);
    setFeedback(null);
    setError(null);
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Could not choose folder.');
  }
}

async function chooseExternalAttachmentRoot(
  folderId: string,
  updateFolder: (folderId: string, update: (current: ExternalSourceSettingsFolder) => ExternalSourceSettingsFolder) => void
) {
  const selectedPath = await selectExternalSourceSettingsFolderPath();
  if (!selectedPath) return;
  updateFolder(folderId, (current) => ({ ...current, attachmentRootPath: selectedPath }));
}

async function chooseExternalSearchFolder(
  folderId: string,
  updateFolder: (folderId: string, update: (current: ExternalSourceSettingsFolder) => ExternalSourceSettingsFolder) => void
) {
  const selectedPath = await selectExternalSourceSettingsFolderPath();
  if (!selectedPath) return;
  updateFolder(folderId, (current) => ({ ...current, folderPath: selectedPath }));
}

async function persistExternalSearchFolders(
  folders: ExternalSourceSettingsFolder[],
  nextSnapshot: string,
  lastSavedSnapshotRef: { current: string },
  setError: (value: string | null) => void,
  setFeedback: (value: string | null) => void,
  setFolders: SetFolders,
  setIsSaving: (value: boolean) => void,
  t: ReturnType<typeof useTranslation>
) {
  setIsSaving(true);
  setError(null);
  try {
    const saved = await saveExternalSourceSettingsFolders(folders.filter((folder) => folder.accessMode !== 'remote_mirror'));
    if (saved === null) return;
    lastSavedSnapshotRef.current = nextSnapshot;
    setFolders(saved);
    setFeedback(t('settings.externalSources.feedback.saved'));
  } catch (nextError) {
    setError(nextError instanceof Error ? nextError.message : t('settings.externalSources.error.save'));
    return;
  } finally {
    setIsSaving(false);
  }
  // Scanning can take long, so the settings stay usable while it runs.
  await rescanExternalSearchFolders(undefined, setError, setFolders, t('settings.externalSources.error.save'));
}

async function rescanExternalSearchFolders(
  folderId: string | undefined,
  setError: (value: string | null) => void,
  setFolders: SetFolders,
  failureMessage: string
) {
  try {
    const rebuilt = await rebuildExternalSourceSettingsIndex(folderId);
    if (!rebuilt) return false;
    setFolders((current) => mergeExternalFolderScanState(current, rebuilt));
    return true;
  } catch (nextError) {
    setError(nextError instanceof Error ? nextError.message : failureMessage);
    return false;
  }
}

async function rebuildExternalSearchFolders(
  folderId: string | undefined,
  setError: (value: string | null) => void,
  setFeedback: (value: string | null) => void,
  setFolders: SetFolders,
  t: ReturnType<typeof useTranslation>
) {
  setFeedback(null);
  setError(null);
  if (!await rescanExternalSearchFolders(folderId, setError, setFolders, t('settings.externalSources.error.updateMirror'))) return;
  setFeedback(folderId ? t('settings.externalSources.feedback.folderMirrorUpdated') : t('settings.externalSources.feedback.allMirrorsUpdated'));
}
