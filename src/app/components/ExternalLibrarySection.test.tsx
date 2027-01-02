import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { openAllFolderSections } from '../../features/nodes/components/folderSectionOpenState.testSupport';
import { FolderSectionStack } from '../../features/nodes/components/FolderSectionStack';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import {
  getExternalFolderRuntimeProvider,
  installExternalFolderRuntimeProvider,
  resetExternalFolderRuntimeProviderForTest
} from '../../shared/platform/externalFolderRuntime';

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

const folders = [
  externalFolder('folder-1', '/library/1act'),
  externalFolder('folder-2', '/library/2think')
];

beforeEach(() => {
  window.localStorage.clear();
  resetExternalFolderRuntimeProviderForTest();
});

beforeEach(openAllFolderSections);

it('shows external folders in the persisted manual order', () => {
  window.localStorage.setItem(
    APP_SETTINGS_STORAGE_KEYS.externalLibraryFolderOrder,
    JSON.stringify([
      { folderPath: 'library/2think', id: 'folder-2' },
      { folderPath: 'library/1act', id: 'folder-1' }
    ])
  );

  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={folders}
      isExternalViewOpen={false}
      onOpenExternalSelection={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );

  expect(screen.getAllByRole('treeitem').map((item) => item.textContent)).toEqual([
    expect.stringContaining('2think'),
    expect.stringContaining('1act')
  ]);
});

it('selects the Readwise group independently of its chevron', () => {
  const onOpenExternalSelection = vi.fn();
  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[
        externalFolder('readwise-reader-import-articles', '/library/Articles'),
        externalFolder('readwise-reader-import-books', '/library/Books')
      ]}
      isExternalViewOpen={false}
      onOpenExternalSelection={onOpenExternalSelection}
      selection={{ kind: 'root' }}
    />
  );

  const group = screen.getByRole('treeitem', { name: /^Readwise$/i });
  fireEvent.click(group);
  expect(onOpenExternalSelection).toHaveBeenCalledWith({ kind: 'group', groupId: 'readwise' });
  expect(group).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('treeitem', { name: /Articles/i })).toBeInTheDocument();
  expect(screen.getByRole('treeitem', { name: /Books/i })).toBeInTheDocument();
  expect(screen.queryByRole('treeitem', { name: /Readwise Articles/i })).toBeNull();
  fireEvent.click(group.querySelector('[data-node-tree-chevron]')!);
  expect(onOpenExternalSelection).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('treeitem', { name: /Articles/i })).toBeNull();
});

it('opens the external root and folder settings from the setup row keyboard path', () => {
  const onOpenExternalLibrarySettings = vi.fn();
  const onOpenExternalSelection = vi.fn();

  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[]}
      isExternalViewOpen
      onOpenExternalLibrarySettings={onOpenExternalLibrarySettings}
      onOpenExternalSelection={onOpenExternalSelection}
      selection={{ kind: 'root' }}
    />
  );

  fireEvent.keyDown(screen.getByRole('treeitem', { name: 'External' }), { key: 'Home' });

  expect(onOpenExternalSelection).toHaveBeenCalledWith({ kind: 'root' });
  expect(onOpenExternalLibrarySettings).toHaveBeenCalledOnce();
});

it('keeps external folder tree left and right arrow behavior on hierarchical rows', () => {
  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[
        externalFolder('readwise-reader-import-articles', '/library/Articles'),
        externalFolder('readwise-reader-import-books', '/library/Books')
      ]}
      isExternalViewOpen={false}
      onOpenExternalSelection={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );

  fireEvent.keyDown(screen.getByRole('treeitem', { name: /^Readwise$/i }), { key: 'ArrowLeft' });

  expect(screen.queryByRole('treeitem', { name: /Articles/i })).toBeNull();

  fireEvent.keyDown(screen.getByRole('treeitem', { name: /^Readwise$/i }), { key: 'ArrowRight' });

  expect(screen.getByRole('treeitem', { name: /Articles/i })).toBeInTheDocument();
});

it('places the external folder icon after the label and keeps the count separate', () => {
  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[externalFolder('folder-1', '/library/1act')]}
      isExternalViewOpen={false}
      onOpenExternalSelection={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );

  const row = screen.getByRole('treeitem', { name: /1act/i });
  expect(row).toHaveTextContent('1');
  expect(row.querySelector('[aria-label="External folder"]')).toBeInTheDocument();
});

it('hides the external folder section when the saved visibility preference is off', () => {
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.externalFoldersEnabled, 'false');

  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[externalFolder('folder-1', '/library/1act')]}
      isExternalViewOpen={false}
      onOpenExternalLibrarySettings={vi.fn()}
      onOpenExternalSelection={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );

  expect(screen.queryByRole('treeitem', { name: 'External' })).toBeNull();
  expect(screen.queryByRole('treeitem', { name: /1act/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('tree')).not.toBeInTheDocument();
});

it('opens setup context menu with Connect folder', () => {
  const onOpenExternalLibrarySettings = vi.fn();

  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[]}
      isExternalViewOpen
      onOpenExternalLibrarySettings={onOpenExternalLibrarySettings}
      onOpenExternalSelection={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );

  fireEvent.contextMenu(screen.getByRole('treeitem', { name: 'External' }), { clientX: 24, clientY: 32 });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Connect folder' }));

  expect(onOpenExternalLibrarySettings).toHaveBeenCalledTimes(1);
});

it('opens external folder context menu actions for regular folders only', () => {
  const onChangeExternalFolder = vi.fn();
  const onOpenExternalLibrarySettings = vi.fn();
  const onRemoveExternalFolder = vi.fn();
  const onRescanExternalFolder = vi.fn();

  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[
        externalFolder('folder-1', '/library/1act'),
        externalFolder('readwise-reader-import-books', '/library/Books')
      ]}
      isExternalViewOpen={false}
      onChangeExternalFolder={onChangeExternalFolder}
      onOpenExternalLibrarySettings={onOpenExternalLibrarySettings}
      onOpenExternalSelection={vi.fn()}
      onRemoveExternalFolder={onRemoveExternalFolder}
      onRescanExternalFolder={onRescanExternalFolder}
      selection={{ kind: 'root' }}
    />
  );

  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /1act/i }), { clientX: 24, clientY: 32 });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Add folder' }));
  expect(onOpenExternalLibrarySettings).toHaveBeenCalledTimes(1);

  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /1act/i }), { clientX: 24, clientY: 32 });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Rescan' }));
  expect(onRescanExternalFolder).toHaveBeenCalledWith('folder-1');

  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /1act/i }), { clientX: 24, clientY: 32 });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Change folder' }));
  expect(onChangeExternalFolder).toHaveBeenCalledWith('folder-1');

  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /1act/i }), { clientX: 24, clientY: 32 });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Remove folder' }));
  expect(onRemoveExternalFolder).toHaveBeenCalledWith('folder-1');

  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /Books/i }), { clientX: 24, clientY: 32 });
  expect(screen.queryByRole('menuitem', { name: 'Remove folder' })).toBeNull();
});

it.each([
  { folders: [], child: /connect.*folder/i },
  { folders, child: /1act/i }
])('selects and folds the reference section independently', ({ folders, child }) => {
  const onOpenExternalSelection = vi.fn();
  renderWithLocalization(
    <FolderSectionStack>
      <ExternalLibrarySection entriesByFolderId={{}} folders={folders} isExternalViewOpen={false}
        onOpenExternalSelection={onOpenExternalSelection} selection={{ kind: 'root' }} />
    </FolderSectionStack>
  );

  const heading = screen.getByRole('treeitem', { name: 'External' });
  expect(heading).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('treeitem', { name: child })).toHaveAttribute('aria-level', '2');

  fireEvent.click(heading);
  expect(onOpenExternalSelection).toHaveBeenCalledWith({ kind: 'root' });
  expect(heading).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(heading.querySelector('[data-node-tree-chevron]')!);
  expect(onOpenExternalSelection).toHaveBeenCalledTimes(1);
  expect(heading).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('treeitem', { name: child })).toBeNull();

  fireEvent.keyDown(heading, { key: 'ArrowRight' });
  expect(screen.getByRole('treeitem', { name: child })).toBeVisible();
});

it('offers only connecting a folder on a built-in sample', () => {
  const onOpenExternalLibrarySettings = vi.fn();
  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[{ ...externalFolder('sample', 'Sample folder'), isSample: true }]}
      isExternalViewOpen={false}
      onOpenExternalLibrarySettings={onOpenExternalLibrarySettings}
      onOpenExternalSelection={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );

  expect(screen.getByRole('treeitem', { name: /Connect folder/i })).toBeInTheDocument();
  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /Sample folder/i }));

  expect(screen.getAllByRole('menuitem')).toHaveLength(1);
  fireEvent.click(screen.getByRole('menuitem'));
  expect(onOpenExternalLibrarySettings).toHaveBeenCalled();
});

it('offers no way to connect a folder where folders cannot be chosen', () => {
  installExternalFolderRuntimeProvider({ ...getExternalFolderRuntimeProvider(), canSelectFolderPath: () => false });
  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[{ ...externalFolder('sample', 'Sample folder'), isSample: true }]}
      isExternalViewOpen={false}
      onOpenExternalLibrarySettings={vi.fn()}
      onOpenExternalSelection={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );

  expect(screen.queryByRole('treeitem', { name: /Connect folder/i })).toBeNull();
  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /Sample folder/i }));
  expect(screen.queryByRole('menuitem')).toBeNull();
});
