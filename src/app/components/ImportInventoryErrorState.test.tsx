import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

const { loadPdfInventoryResult } = vi.hoisted(() => ({
  loadPdfInventoryResult: vi.fn()
}));

vi.mock('../../shared/platform/pdfImportsInventoryLoadResult', () => ({
  loadRuntimePdfImportsInventoryResult: loadPdfInventoryResult
}));

import { ImportSourceWorkspacePdfPage } from './ImportSourceWorkspacePdfPage';

const EMPTY_PDF_INVENTORY = {
  items: [],
  scannedAt: '2026-05-14T00:00:00.000Z'
};

const PDF_INVENTORY_WITH_ITEM = {
  ...EMPTY_PDF_INVENTORY,
  items: [
    {
      lastImportedAt: '2026-05-14T00:00:00.000Z',
      latestNodeId: 'node-pdf-1',
      nodeStatus: 'generated',
      pdfIndexedAt: '2026-05-14T00:05:00.000Z',
      pdfIndexStatus: 'ready',
      sourceFingerprint: 'pdf-1',
      sourceLocator: '/tmp/deep-work.pdf',
      sourceName: 'Deep Work PDF'
    }
  ]
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('PDF import inventory states', () => {
  it('keeps raw PDF load errors in the description and retries the inventory load', async () => {
    loadPdfInventoryResult.mockResolvedValue({ message: 'EACCES: permission denied', status: 'failed' });

    renderWithLocalization(<ImportSourceWorkspacePdfPage open />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load PDFs');
    expect(screen.getByRole('alert')).toHaveTextContent('EACCES: permission denied');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(loadPdfInventoryResult).toHaveBeenCalledTimes(2);
    });
  });

  it('shows a disabled desktop-runtime state for PDF imports without Retry', async () => {
    loadPdfInventoryResult.mockResolvedValue({ status: 'unavailable' });

    renderWithLocalization(<ImportSourceWorkspacePdfPage open />);

    expect(await screen.findByText('Available in the desktop app')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Open Foliole in the desktop app to load PDFs.');
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('keeps empty PDF imports distinct from failed loads', async () => {
    loadPdfInventoryResult.mockResolvedValue({ inventory: EMPTY_PDF_INVENTORY, status: 'loaded' });

    renderWithLocalization(<ImportSourceWorkspacePdfPage open />);

    expect(await screen.findByText('PDF is empty')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders loaded PDF imports as catalog rows', async () => {
    loadPdfInventoryResult.mockResolvedValue({ inventory: PDF_INVENTORY_WITH_ITEM, status: 'loaded' });

    renderWithLocalization(<ImportSourceWorkspacePdfPage open />);

    expect(await screen.findByText('Deep Work PDF')).toBeInTheDocument();
    expect(screen.getByText('Indexed')).toBeInTheDocument();
  });
});
