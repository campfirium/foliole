import { expect, it } from 'vitest';

import type { RuntimePdfImportsInventory } from '../../shared/platform/pdfImportsRuntimeRepository';

import { filterPdfInventory, sortPdfItems } from './ImportSourceWorkspacePdfPage';

it('filters and sorts PDFs for the PDF panel', () => {
  const inventory: RuntimePdfImportsInventory = {
    items: [
      {
        lastImportedAt: '2026-04-04T01:00:00.000Z',
        latestNodeId: 'node-z',
        nodeStatus: 'generated',
        pdfIndexedAt: '2026-04-04T01:05:00.000Z',
        pdfIndexStatus: 'ready',
        sourceFingerprint: 'pdf-z',
        sourceLocator: '/tmp/Zebra.pdf',
        sourceName: 'Zebra.pdf'
      },
      {
        lastImportedAt: '2026-04-04T02:00:00.000Z',
        latestNodeId: 'node-a',
        nodeStatus: 'generated',
        pdfIndexedAt: '2026-04-04T02:05:00.000Z',
        pdfIndexStatus: 'ready',
        sourceFingerprint: 'pdf-a',
        sourceLocator: '/tmp/Alpha.pdf',
        sourceName: 'Alpha.pdf'
      }
    ],
    scannedAt: '2026-04-04T02:06:00.000Z'
  };

  expect(filterPdfInventory('alpha', inventory)?.items.map((item) => item.sourceName)).toEqual(['Alpha.pdf']);
  expect(sortPdfItems(inventory.items, 'title', 'asc').map((item) => item.sourceName)).toEqual(['Alpha.pdf', 'Zebra.pdf']);
});
