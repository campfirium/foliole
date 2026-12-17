import { expect, it } from 'vitest';

import { prepareSelectedTextImport } from './selectedImportFile';

const pdf = new TextEncoder().encode('%PDF-1.7\n%%EOF');

it('records where a downloaded PDF came from, so the same address finds it again', async () => {
  const downloaded = await prepareSelectedTextImport({ name: 'Paper.pdf', arrayBuffer: async () => pdf.slice().buffer,
    sourceLocator: 'https://arxiv.org/abs/2405.00007' });
  expect(downloaded.sourceLocator).toBe('https://arxiv.org/abs/2405.00007');
  expect(downloaded.nodeTitle).toBe('Paper');
  const picked = await prepareSelectedTextImport({ name: 'Paper.pdf', arrayBuffer: async () => pdf.slice().buffer });
  expect(picked.sourceLocator).toBe('Paper.pdf');
});
