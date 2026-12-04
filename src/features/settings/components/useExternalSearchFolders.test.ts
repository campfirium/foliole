import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import {
  getExternalFolderRuntimeProvider,
  installExternalFolderRuntimeProvider,
  resetExternalFolderRuntimeProviderForTest
} from '../../../shared/platform/externalFolderRuntime';
import {
  createDraftExternalSourceFolder,
  loadExternalSourceSettingsFolders,
  resetExternalSourceSettingsFoldersCacheForTest,
  type ExternalSourceSettingsFolder
} from '../../../shared/platform/externalSourceSettingsRepository';

import { useExternalSearchFolders } from './useExternalSearchFolders';

vi.mock('../../../shared/localization/LocalizationProvider', () => {
  const translate = (key: string) => key;
  return { useTranslation: () => translate };
});

afterEach(() => {
  resetExternalFolderRuntimeProviderForTest();
  resetExternalSourceSettingsFoldersCacheForTest();
});

it('shows the current indexing result when opening settings after a background refresh', async () => {
  const folder = createDraftExternalSourceFolder('/library');
  let current: ExternalSourceSettingsFolder[] = [{ ...folder, status: 'error', lastError: 'Indexing failed' }];
  installExternalFolderRuntimeProvider({
    ...getExternalFolderRuntimeProvider(),
    loadFolders: async () => current
  });
  await loadExternalSourceSettingsFolders();
  current = [{ ...folder, status: 'ready', lastError: null, documentCount: 1 }];

  const { result } = renderHook(() => useExternalSearchFolders());

  await waitFor(() => expect(result.current.isLoadingExternalSearchFolders).toBe(false));
  expect(result.current.externalSearchFolders).toMatchObject([
    { status: 'ready', lastError: null, documentCount: 1 }
  ]);
});

it('keeps settings usable during a rescan and keeps edits made while it runs', async () => {
  const folder = createDraftExternalSourceFolder('/library');
  let finishRescan!: (folders: ExternalSourceSettingsFolder[]) => void;
  installExternalFolderRuntimeProvider({
    ...getExternalFolderRuntimeProvider(),
    loadFolders: async () => [folder],
    rebuildIndex: () => new Promise((resolve) => { finishRescan = resolve; }),
    saveFolders: async (folders) => folders
  });
  const { result } = renderHook(() => useExternalSearchFolders());
  await waitFor(() => expect(result.current.isLoadingExternalSearchFolders).toBe(false));

  act(() => result.current.onRebuildExternalSearchIndex(folder.id));
  expect(result.current.isSavingExternalSearchFolders).toBe(false);
  act(() => result.current.onUpdateExternalSearchFolder(folder.id, { excludedDirs: ['drafts'] }));
  await act(async () => finishRescan([{ ...folder, documentCount: 4, status: 'ready' }]));

  expect(result.current.externalSearchFolders).toMatchObject([
    { documentCount: 4, excludedDirs: ['drafts'], status: 'ready' }
  ]);
});
