import { useEffect, useRef, useState } from 'react';

import {
  createDefaultImportManagerSettings,
  type ImportManagerSettings,
  type ImportNodeTitleStrategy,
  type ReadwiseSourceMode,
} from '../../../lib/core/import/importManagerSettings';
import type {
  ReadwiseAutoImportPolicy,
  ReadwiseImportDestination
} from '../../../lib/core/import/readwiseAutoImportPolicy';
import type { ReadwiseReaderConfig } from '../../../lib/core/import/readwiseReaderSettings';
import { selectRuntimeFolder } from '../../shared/platform/folderSelectionRuntimeRepository';

import { createGenericSourceActions } from './importSourceGenericActions';
import { createKeepImportActions } from './importSourceKeepActions';
import { createReadwiseReaderImportActions } from './importSourceReadwiseRuntimeActions';
import {
  loadImportSourceWorkspaceSettings,
  saveImportSourceWorkspaceSettings
} from './importSourceWorkspaceSettings';
type SetSettings = ReturnType<typeof usePersistedImportSourceWorkspaceSettings>[1];

function usePersistedImportSourceWorkspaceSettings() {
  const [settings, setSettings] = useState<ImportManagerSettings>(
    createDefaultImportManagerSettings
  );
  const [hydrated, setHydrated] = useState(false);
  const localChangesRef = useRef(false);
  const setDirtySettings: typeof setSettings = (updater) => {
    localChangesRef.current = true;
    setSettings(updater);
  };
  useEffect(() => {
    let active = true;
    void loadImportSourceWorkspaceSettings().then((nextSettings) => {
      if (!active) {
        return;
      }
      setHydrated(true);
      if (localChangesRef.current) {
        return;
      }
      setSettings((current) =>
        JSON.stringify(current) === JSON.stringify(nextSettings) ? current : nextSettings
      );
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !localChangesRef.current) {
      return;
    }
    void saveImportSourceWorkspaceSettings(settings);
  }, [hydrated, settings]);
  return [settings, setDirtySettings] as const;
}

async function selectFolderPath() {
  return selectRuntimeFolder();
}

function createWorkspaceMetaActions(setSettings: SetSettings) {
  return {
    handleSaveReadwiseReaderConfig(config: ReadwiseReaderConfig) {
      setSettings((current) => ({
        ...current,
        readwiseReaderConfig: config
      }));
    },
    handleChangeReadwiseAutoImportPolicy(
      field: Exclude<keyof ReadwiseAutoImportPolicy, 'version'>,
      value: ReadwiseImportDestination | string
    ) {
      setSettings((current) => ({
        ...current,
        readwiseAutoImportPolicy: { ...current.readwiseAutoImportPolicy, [field]: value }
      }));
    },
    handleChangeTitleStrategy(titleStrategy: ImportNodeTitleStrategy) {
      setSettings((current) => ({
        ...current,
        titleStrategy
      }));
    },
    handleChangeReadwiseSourceMode(readwiseSourceMode: ReadwiseSourceMode) {
      setSettings((current) => ({
        ...current,
        readwiseSourceMode
      }));
    },
    setDetailsOpen(updater: (current: boolean) => boolean) {
      setSettings((current) => ({
        ...current,
        detailsOpen: updater(current.detailsOpen)
      }));
    }
  };
}

export function useImportSourceWorkspaceState() {
  const [settings, setSettings] = usePersistedImportSourceWorkspaceSettings();
  async function handleCommitReadwiseApiPolicy(policy: ReadwiseAutoImportPolicy) {
    const nextSettings = { ...settings, readwiseAutoImportPolicy: policy };
    setSettings(nextSettings);
    await saveImportSourceWorkspaceSettings(nextSettings);
  }
  return {
    detailsOpen: settings.detailsOpen,
    ...createGenericSourceActions(setSettings, selectFolderPath),
    ...createKeepImportActions(settings, setSettings),
    ...createReadwiseReaderImportActions(settings, setSettings),
    ...createWorkspaceMetaActions(setSettings),
    readwiseReaderConfig: settings.readwiseReaderConfig,
    readwiseApiMigrationCompleted: settings.readwiseApiMigrationCompleted,
    handleCommitReadwiseApiPolicy,
    readwiseAutoImportPolicy: settings.readwiseAutoImportPolicy,
    readwiseSourceMode: settings.readwiseSourceMode,
    readwiseSourceModeConflict: settings.readwiseSourceModeConflict,
    sources: settings.sources,
    titleStrategy: settings.titleStrategy
  };
}
