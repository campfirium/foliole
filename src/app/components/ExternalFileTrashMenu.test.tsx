import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import type { ElectronAPI } from '../../shared/platform/electronApi';
import { registerAppConfirmationHandler } from '../../shared/ui/appConfirmation';

import { ExternalLibraryListPanel } from './ExternalLibraryListPanel';

const folder = {
  attachmentMode: 'document_relative_first_then_fixed_root' as const,
  attachmentRootPath: null,
  createdAt: '2026-04-21T00:00:00.000Z',
  documentCount: 2,
  excludedDirs: [],
  folderPath: '/library/articles',
  id: 'folder-1',
  indexedAt: '2026-04-21T00:00:00.000Z',
  lastError: null,
  sourceRef: 'source-1',
  status: 'ready' as const,
  updatedAt: '2026-04-21T00:00:00.000Z'
};
const MENU_ITEM = 'Move original file to system trash…';
const invoke = vi.fn();
const confirm = vi.fn<() => Promise<boolean>>();
let unregister = () => undefined as void;

function entry(name: string, modifiedAt: string) {
  return { absolutePath: `/library/articles/${name}.md`, extension: 'md' as const, fileName: `${name}.md`, folderId: 'folder-1',
    folderPath: '/library/articles', modifiedAt, openingText: null, relativePath: `${name}.md`, title: name };
}

function renderList(folderPatch: object = {}) {
  const onOpen = vi.fn();
  renderWithLocalization(
    <ExternalLibraryListPanel
      entriesByFolderId={{ 'folder-1': [entry('first', '2026-04-22T00:00:00.000Z'), entry('second', '2026-04-21T00:00:00.000Z')] }}
      folders={[{ ...folder, ...folderPatch }]}
      onOpenExternalSelection={onOpen}
      selection={{ absolutePath: '/library/articles/first.md', folderId: 'folder-1', kind: 'document' }}
    />
  );
  return onOpen;
}

beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ status: 'trashed' });
  confirm.mockReset().mockResolvedValue(true);
  unregister = registerAppConfirmationHandler(confirm);
  window.electronAPI = { invoke } as unknown as ElectronAPI;
});

afterEach(() => {
  unregister();
  delete window.electronAPI;
});

it('moves the file after confirmation and shows the next document', async () => {
  const onOpen = renderList();
  fireEvent.contextMenu(screen.getByRole('treeitem', { name: 'first' }));
  fireEvent.click(screen.getByText(MENU_ITEM));

  await waitFor(() => expect(onOpen).toHaveBeenCalledWith({
    absolutePath: '/library/articles/second.md', folderId: 'folder-1', kind: 'document'
  }));
  expect(invoke).toHaveBeenCalledWith(NATIVE_COMMANDS.trashExternalFolderFile, { path: '/library/articles/first.md' });
});

it('leaves the file alone when the confirmation is cancelled', async () => {
  confirm.mockResolvedValue(false);
  const onOpen = renderList();
  fireEvent.keyDown(screen.getByRole('treeitem', { name: 'first' }), { key: 'Delete' });

  await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
  await Promise.resolve();
  expect(invoke).not.toHaveBeenCalledWith(NATIVE_COMMANDS.trashExternalFolderFile, expect.anything());
  expect(onOpen).not.toHaveBeenCalled();
});

it.each([
  ['a mirror of another device', { accessMode: 'remote_mirror' as const }],
  ['a built-in sample', { isSample: true }],
  ['Readwise', { sourceRef: undefined }]
])('offers nothing for files of %s', (_label, patch) => {
  renderList(patch);
  const row = screen.getByRole('treeitem', { name: 'first' });
  fireEvent.contextMenu(row);
  fireEvent.keyDown(row, { key: 'Delete' });
  expect(screen.queryByText(MENU_ITEM)).toBeNull();
  expect(confirm).not.toHaveBeenCalled();
});
