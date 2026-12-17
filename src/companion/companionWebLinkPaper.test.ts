import { expect, it, vi } from 'vitest';

vi.mock('./companionFileImportActions', () => ({ createCompanionFileImportHandler: vi.fn() }));
vi.mock('../shared/platform/companion/runtime/companionWebLinkImport', () => ({ downloadCompanionArxivPdf: vi.fn() }));

import { importCompanionPaperPdf } from './companionWebLinkPaper';

const outcome = { kind: 'paper' as const, paper: { id: '2405.00007', version: null }, url: 'https://arxiv.org/abs/2405.00007' };
const workspace = { refreshAfterMutation: vi.fn(async () => undefined) };
const file = { name: 'Paper.pdf', arrayBuffer: async () => new ArrayBuffer(0) };

it('imports the downloaded PDF like a picked file, says so, and removes the download', async () => {
  const dispose = vi.fn(async () => undefined);
  const importFile = vi.fn(async () => ({ nodeId: 'node-pdf' }));
  await expect(importCompanionPaperPdf(outcome, workspace, undefined,
    { download: async () => ({ kind: 'file', file, dispose }), importFile }))
    .resolves.toEqual({ nodeId: 'node-pdf', webLinkNotice: 'paper_pdf' });
  expect(importFile).toHaveBeenCalledWith(file);
  expect(dispose).toHaveBeenCalled();
});

it('removes the download when the import fails, and passes on why a PDF stays a link', async () => {
  const dispose = vi.fn(async () => undefined);
  await expect(importCompanionPaperPdf(outcome, workspace, undefined,
    { download: async () => ({ kind: 'file', file, dispose }), importFile: async () => { throw new Error('disk full'); } }))
    .rejects.toThrow('disk full');
  expect(dispose).toHaveBeenCalled();
  await expect(importCompanionPaperPdf(outcome, workspace, undefined,
    { download: async () => ({ kind: 'fallback', reason: 'too_large' }), importFile: vi.fn() }))
    .resolves.toEqual({ fallback: 'too_large' });
});
