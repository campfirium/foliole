import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { openAllFolderSections } from '../../features/nodes/components/folderSectionOpenState.testSupport';
import { FolderSectionStack } from '../../features/nodes/components/FolderSectionStack';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { ExternalFolderSettingsActionContext } from './externalFolderSettingsActionContext';
import { ExternalLibrarySection } from './ExternalLibrarySection';

function externalFolder(id: string, folderPath: string) {
  return {
    attachmentMode: 'document_relative_first_then_fixed_root' as const,
    attachmentRootPath: null,
    createdAt: '2026-04-21T00:00:00.000Z',
    documentCount: 1,
    excludedDirs: [],
    folderPath,
    id,
    indexedAt: '2026-04-21T00:00:00.000Z',
    lastError: null,
    status: 'ready' as const,
    updatedAt: '2026-04-21T00:00:00.000Z'
  };
}

const opened = externalFolder('opened-external-documents', 'Local');
const readwise = externalFolder('readwise-reader-import-articles', '/library/Articles');
const connected = externalFolder('folder-1', '/library/1act');

function renderSection(folders: ReturnType<typeof externalFolder>[]) {
  return renderWithLocalization(
    <FolderSectionStack>
      <ExternalLibrarySection entriesByFolderId={{}} folders={folders} isExternalViewOpen={false}
        onOpenExternalSelection={vi.fn()} selection={{ kind: 'root' }} />
    </FolderSectionStack>
  );
}

const connectRow = () => screen.queryByRole('treeitem', { name: 'Connect folder' });

beforeEach(() => {
  window.localStorage.clear();
  openAllFolderSections();
});

it.each([['opened files', opened], ['Readwise', readwise]])('keeps Connect folder beside %s', (_name, folder) => {
  renderSection([folder]);
  expect(connectRow()).toBeInTheDocument();
});

it('drops Connect folder once a folder is connected', () => {
  renderSection([opened, connected]);
  expect(connectRow()).toBeNull();
});

it('stops offering Connect folder after it was opened once, including after a restart', () => {
  const view = renderSection([opened]);
  fireEvent.click(connectRow()!);
  expect(screen.getByRole('dialog', { name: 'Connect an external folder' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(connectRow()).toBeNull();

  view.unmount();
  renderSection([opened]);
  expect(screen.getByRole('treeitem', { name: 'External' })).toBeInTheDocument();
  expect(connectRow()).toBeNull();
});

it.each([['no folder', []], ['a connected folder', [connected]]])('opens External folder settings from the heading menu with %s', (_name, folders) => {
  const openSettings = vi.fn();
  renderWithLocalization(
    <ExternalFolderSettingsActionContext.Provider value={openSettings}>
      <FolderSectionStack>
        <ExternalLibrarySection entriesByFolderId={{}} folders={folders} isExternalViewOpen={false}
          onOpenExternalLibrarySettings={vi.fn()} onOpenExternalSelection={vi.fn()} selection={{ kind: 'root' }} />
      </FolderSectionStack>
    </ExternalFolderSettingsActionContext.Provider>
  );
  fireEvent.contextMenu(screen.getByRole('treeitem', { name: 'External' }));
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['External folder settings…']);
  fireEvent.click(screen.getByRole('menuitem'));
  expect(openSettings).toHaveBeenCalledOnce();
  expect(screen.queryByRole('menuitem')).toBeNull();
});
