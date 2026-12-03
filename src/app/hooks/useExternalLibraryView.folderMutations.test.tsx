import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import { removeExternalSource } from '../../features/settings/components/externalSourceManagement';
import { LocalizationProvider } from '../../shared/localization/LocalizationProvider';
import type { ElectronAPI } from '../../shared/platform/electronApi';
import { resetExternalSourceSettingsFoldersCacheForTest } from '../../shared/platform/externalSourceSettingsRepository';

import { useExternalLibraryView } from './useExternalLibraryView';

const { requestAppConfirmation } = vi.hoisted(() => ({ requestAppConfirmation: vi.fn() }));

vi.mock('../../shared/ui', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../shared/ui')>(),
  requestAppConfirmation
}));

const OPENED = 'opened-external-documents';
const READWISE = 'readwise-reader-import-articles';

function nativeFolder(id: string, folderPath: string, extra: Record<string, unknown> = {}) {
  return {
    access_mode: 'local', attachment_mode: 'document_relative_first_then_fixed_root', attachment_root_path: null,
    created_at: '2026-04-21T00:00:00.000Z', document_count: 1, excluded_dirs: [], folder_path: folderPath, id,
    indexed_at: '2026-04-21T00:00:00.000Z', last_error: null, source_ref: `external:${id}`, status: 'ready',
    updated_at: '2026-04-21T00:00:00.000Z', ...extra
  };
}

function installBackend() {
  const state = {
    local: [nativeFolder('docs', '/library/docs'), nativeFolder('notes', '/library/notes')],
    remote: nativeFolder('mirror', 'C:\\remote', { access_mode: 'remote_mirror', mirror_enabled: true }),
    selectedPath: '/library/new'
  };
  const readwise = nativeFolder(READWISE, '/readwise/articles', { source_ref: undefined });
  const opened = nativeFolder(OPENED, 'Local', { source_ref: undefined });
  const all = () => [...state.local, state.remote, opened, readwise];
  const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
    if (command === NATIVE_COMMANDS.loadExternalSearchFolders) return all();
    if (command === NATIVE_COMMANDS.loadExternalSearchBrowseEntries) return [];
    if (command === NATIVE_COMMANDS.selectImportDirectory) return state.selectedPath;
    if (command === NATIVE_COMMANDS.saveExternalSearchFolders) {
      for (const input of args?.folders as Array<{ folder_path: string; id: string }>) {
        const next = nativeFolder(input.id, input.folder_path);
        const index = state.local.findIndex((folder) => folder.id === input.id);
        if (index >= 0) state.local[index] = next;
        else state.local.push(next);
      }
      return all();
    }
    // The rebuild result carries no Opened group.
    if (command === NATIVE_COMMANDS.rebuildExternalSearchIndex) return [...state.local, state.remote, readwise];
    if (command === NATIVE_COMMANDS.previewSourceManagement) {
      return { action: 'remove_source', source_count: 1, sources: [{ root_path: '/library/docs' }], topic_count: 2 };
    }
    if (command === NATIVE_COMMANDS.confirmSourceManagement) {
      state.local = state.local.filter((folder) => folder.source_ref !== args?.source_ref);
      return { action: 'remove_source', changed_source_count: 1 };
    }
    return null;
  });
  window.electronAPI = { invoke } as unknown as ElectronAPI;
  return invoke;
}

async function renderView() {
  const view = renderHook(() => useExternalLibraryView(), {
    wrapper: ({ children }: { children: ReactNode }) => <LocalizationProvider>{children}</LocalizationProvider>
  });
  await waitFor(() => expect(view.result.current.folders).toHaveLength(5));
  return view;
}

function folderIds(view: Awaited<ReturnType<typeof renderView>>) {
  return view.result.current.folders.map((folder) => folder.id);
}

function savedIds(invoke: ReturnType<typeof installBackend>) {
  const call = invoke.mock.calls.find(([command]) => command === NATIVE_COMMANDS.saveExternalSearchFolders);
  return (call?.[1]?.folders as Array<{ id: string }>).map((folder) => folder.id);
}

beforeEach(() => {
  vi.restoreAllMocks();
  requestAppConfirmation.mockReset();
  resetExternalSourceSettingsFoldersCacheForTest();
  delete window.electronAPI;
});

it('removes a folder from the sidebar after confirming its impact and keeps managed groups', async () => {
  const invoke = installBackend();
  requestAppConfirmation.mockResolvedValue(true);
  const view = await renderView();
  act(() => view.result.current.openExternalFolder('docs'));

  await act(async () => view.result.current.removeExternalFolder('docs'));

  await waitFor(() => expect(folderIds(view)).toEqual(['notes', 'mirror', OPENED, READWISE]));
  expect(requestAppConfirmation).toHaveBeenCalledTimes(1);
  expect(invoke).toHaveBeenCalledWith(NATIVE_COMMANDS.confirmSourceManagement,
    { action: 'remove_source', source_ref: 'external:docs' });
  expect(view.result.current.selection).toEqual({ kind: 'root' });
  expect(view.result.current.isExternalViewOpen).toBe(false);
});

it('keeps the folder when the removal is cancelled', async () => {
  const invoke = installBackend();
  requestAppConfirmation.mockResolvedValue(false);
  const view = await renderView();

  await act(async () => view.result.current.removeExternalFolder('docs'));

  await waitFor(() => expect(requestAppConfirmation).toHaveBeenCalled());
  expect(invoke.mock.calls.map(([command]) => command)).not.toContain(NATIVE_COMMANDS.confirmSourceManagement);
  expect(folderIds(view)).toContain('docs');
});

it.each([
  ['adding', (view: Awaited<ReturnType<typeof renderView>>) => view.result.current.connectExternalFolder(), 6],
  ['changing', (view: Awaited<ReturnType<typeof renderView>>) => view.result.current.changeExternalFolder('docs'), 5]
])('saves only this device folders and keeps managed groups after %s a folder', async (_label, run, count) => {
  const invoke = installBackend();
  const view = await renderView();

  await act(async () => run(view));

  await waitFor(() => expect(invoke.mock.calls.map(([command]) => command))
    .toContain(NATIVE_COMMANDS.rebuildExternalSearchIndex));
  await waitFor(() => expect(folderIds(view)).toEqual(expect.arrayContaining([OPENED, READWISE])));
  expect(folderIds(view)).toHaveLength(count);
  expect(savedIds(invoke)).toHaveLength(count - 3);
  for (const id of [OPENED, READWISE, 'mirror']) expect(savedIds(invoke)).not.toContain(id);
});

it('keeps managed groups after rescanning a folder', async () => {
  const invoke = installBackend();
  const view = await renderView();

  await act(async () => view.result.current.rescanExternalFolder('docs'));

  await waitFor(() => expect(invoke.mock.calls.map(([command]) => command))
    .toContain(NATIVE_COMMANDS.rebuildExternalSearchIndex));
  await waitFor(() => expect(folderIds(view)).toEqual(['docs', 'notes', 'mirror', OPENED, READWISE]));
});

it('updates the sidebar when settings removes a source', async () => {
  installBackend();
  requestAppConfirmation.mockResolvedValue(true);
  const view = await renderView();

  await act(async () => { await removeExternalSource('external:docs', () => undefined, (key) => key); });

  await waitFor(() => expect(folderIds(view)).toEqual(['notes', 'mirror', OPENED, READWISE]));
});
