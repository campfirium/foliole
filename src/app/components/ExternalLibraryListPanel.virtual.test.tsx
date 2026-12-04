import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { ExternalLibraryListPanel } from './ExternalLibraryListPanel';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
});
afterEach(() => vi.restoreAllMocks());

const folders = [{
  attachmentMode: 'document_relative_first_then_fixed_root' as const,
  attachmentRootPath: null,
  createdAt: '2026-04-21T00:00:00.000Z',
  documentCount: 3000,
  excludedDirs: [],
  folderPath: '/library',
  id: 'folder-1',
  indexedAt: '2026-04-21T00:00:00.000Z',
  lastError: null,
  status: 'ready' as const,
  updatedAt: '2026-04-21T00:00:00.000Z'
}];

const entries = Array.from({ length: 3000 }, (_, index) => ({
  absolutePath: `/library/${index}.md`,
  extension: 'md' as const,
  fileName: `${index}.md`,
  folderId: 'folder-1',
  folderPath: '/library',
  modifiedAt: '2026-04-21T00:00:00.000Z',
  openingText: null,
  relativePath: `${index}.md`,
  title: `Document ${index}`
}));

it('draws only the rows near the viewport however many documents the folder holds', () => {
  renderWithLocalization(
    <ExternalLibraryListPanel
      entriesByFolderId={{ 'folder-1': entries }}
      folders={folders}
      onOpenExternalSelection={() => undefined}
      selection={{ folderId: 'folder-1', kind: 'folder' }}
    />
  );

  const rows = screen.getAllByRole('treeitem');
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.length).toBeLessThan(60);
  expect(rows[0]).toHaveAttribute('aria-setsize', '3000');
});
