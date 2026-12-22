import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { PdfImportsInventorySection } from './ImportPdfOverviewSection';

it('renders pdf inventory inside the shared list surface', () => {
  renderWithLocalization(
    <PdfImportsInventorySection
      inventory={{
        items: [
          {
            lastImportedAt: '2026-04-10T07:30:00.000Z',
            latestNodeId: 'node-pdf-1',
            nodeStatus: 'generated',
            pdfIndexedAt: '2026-04-10T07:35:00.000Z',
            pdfIndexStatus: 'ready',
            sourceFingerprint: 'pdf-1',
            sourceLocator: '/library/pdfs/essay.pdf',
            sourceName: 'Essay PDF'
          }
        ],
        scannedAt: '2026-04-10T08:00:00.000Z'
      }}
    />
  );

  expect(screen.getByRole('heading', { level: 2, name: 'PDF inventory' })).toBeInTheDocument();
  expect(screen.getByText('Essay PDF')).toBeInTheDocument();
  expect(screen.getByText('pdf · /library/pdfs/essay.pdf')).toBeInTheDocument();
  expect(screen.getByText('Indexed')).toBeInTheDocument();
  expect(screen.getByText('Loaded')).toBeInTheDocument();
  expect(screen.getByText('The imported topic is available and the PDF index is ready.')).toBeInTheDocument();
  expect(screen.getByLabelText('Date imported 2026-04-10 07:30')).toHaveTextContent('2026-04-10 07:30');
});
