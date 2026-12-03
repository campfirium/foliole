import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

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

it('offers folder actions only for folders stored on this device', () => {
  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[
        externalFolder('folder-1', '/library/1act'),
        { ...externalFolder('folder-2', '/library/2think'), accessMode: 'remote_mirror' as const }
      ]}
      isExternalViewOpen={false}
      onOpenExternalSelection={vi.fn()}
      onRemoveExternalFolder={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );

  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /2think/ }));
  expect(screen.queryByText('Remove folder')).toBeNull();
  fireEvent.contextMenu(screen.getByRole('treeitem', { name: /1act/ }));
  expect(screen.getByText('Remove folder')).toBeTruthy();
});
