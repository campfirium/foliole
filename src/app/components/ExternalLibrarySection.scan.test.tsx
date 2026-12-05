import { fireEvent, screen, within } from '@testing-library/react';
import { beforeAll, expect, it, vi } from 'vitest';

import { getStoredAppLocale } from '../../shared/localization/appLanguage';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../shared/localization/translations';

import { ExternalLibrarySection } from './ExternalLibrarySection';

vi.mock('../../shared/platform/external/externalFolderScanRepository', () => ({
  cancelRuntimeExternalFolderScan: vi.fn(),
  useRuntimeExternalFolderScans: () => new Map([['docs', { completed: 6325, folder_id: 'docs', stage: 'read', total: 30000 }]])
}));

beforeAll(() => preloadTranslationCatalog(getStoredAppLocale()));

it('keeps the processed count off a scanning folder row until the spinner is hovered', async () => {
  renderWithLocalization(
    <ExternalLibrarySection
      entriesByFolderId={{}}
      folders={[{
        attachmentMode: 'document_relative_first_then_fixed_root', attachmentRootPath: null,
        createdAt: '2026-04-21T00:00:00.000Z', documentCount: 12, excludedDirs: [], folderPath: '/library/notes',
        id: 'docs', indexedAt: null, lastError: null, status: 'indexing', updatedAt: '2026-04-21T00:00:00.000Z'
      }]}
      isExternalViewOpen={false}
      onOpenExternalSelection={vi.fn()}
      selection={{ kind: 'root' }}
    />
  );
  const row = screen.getByRole('treeitem', { name: /notes/u });
  expect(row.textContent).not.toMatch(/\d/u);
  expect(screen.queryByRole('tooltip')).toBeNull();

  fireEvent.pointerMove(within(row).getByRole('status'), { pointerType: 'mouse' });

  expect(await screen.findByRole('tooltip')).toHaveTextContent(/6325/u);
});
