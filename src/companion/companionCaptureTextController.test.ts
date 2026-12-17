import { beforeEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({ native: vi.fn(), persist: vi.fn() }));
vi.mock('./companionCaptureTextActions', () => ({
  getCompanionCaptureTextErrorCode: () => null,
  persistCompanionCapturedText: runtime.persist
}));
vi.mock('../shared/platform/companionWorkspaceRuntimeRepository', () => ({ isAvailableNativeCompanionRuntime: runtime.native }));
vi.mock('../shared/platform/companion/runtime/companionWebLinkImport', () => ({ importCompanionWebLink: vi.fn() }));
vi.mock('./companionWebLinkPaper', () => ({ importCompanionPaperPdf: vi.fn(),
  pendingLargeCompanionPaperPdf: (_outcome: unknown, bytes: number | null) => ({ bytes, download: async () => null }) }));

import { createCompanionCaptureTextSaveHandler } from './companionCaptureTextController';

const workspace = () => ({
  bootstrapState: { device_id: 'device' }, refreshAfterMutation: vi.fn(async () => undefined),
  state: { workspace_snapshot: {} }
}) as never;

beforeEach(() => {
  vi.clearAllMocks();
  runtime.native.mockReturnValue(true);
  runtime.persist.mockResolvedValue({ nodeId: 'node-note', published: true, snapshot: {} });
});

it('brings in the page of one pasted web address and opens it', async () => {
  const importWebLink = vi.fn(async () => ({ kind: 'imported' as const, nodeId: 'node-page', notice: 'existing' as const }));
  const save = createCompanionCaptureTextSaveHandler(workspace(), 'folder-1', importWebLink);
  await expect(save(' https://blog.example/posts/1 ', { fromClipboard: true }))
    .resolves.toEqual({ nodeId: 'node-page', webLinkNotice: 'existing' });
  expect(importWebLink).toHaveBeenCalledWith('https://blog.example/posts/1', 'folder-1');
  expect(runtime.persist).not.toHaveBeenCalled();
});

it('keeps the link as a note, with the reason, when the page cannot be brought in', async () => {
  const importWebLink = vi.fn(async () => ({ kind: 'fallback' as const, reason: 'blocked' as const }));
  const save = createCompanionCaptureTextSaveHandler(workspace(), undefined, importWebLink);
  await expect(save('https://www.zhihu.com/question/1', { fromClipboard: true }))
    .resolves.toEqual({ nodeId: 'node-note', webLinkNotice: 'blocked' });
  expect(runtime.persist).toHaveBeenCalledWith(expect.objectContaining({ text: 'https://www.zhihu.com/question/1' }));
});

it('saves a typed address, or pasted text with other words, as text', async () => {
  const importWebLink = vi.fn();
  const save = createCompanionCaptureTextSaveHandler(workspace(), undefined, importWebLink);
  await save('https://blog.example/posts/1');
  await save('Read https://blog.example/posts/1', { fromClipboard: true });
  expect(importWebLink).not.toHaveBeenCalled();
  expect(runtime.persist).toHaveBeenCalledTimes(2);
});

it('imports a pasted paper with no web version as its PDF, or keeps the link when the PDF cannot be fetched', async () => {
  const paper = { kind: 'paper' as const, paper: { id: '2405.00007', version: null }, url: 'https://arxiv.org/abs/2405.00007' };
  const importWebLink = vi.fn(async () => paper);
  const importPaper = vi.fn().mockResolvedValueOnce({ nodeId: 'node-pdf', webLinkNotice: 'paper_pdf' })
    .mockResolvedValueOnce({ fallback: 'too_large', bytes: 180 }).mockResolvedValueOnce({ fallback: 'unreachable' });
  const save = createCompanionCaptureTextSaveHandler(workspace(), undefined, importWebLink, importPaper);
  await expect(save(paper.url, { fromClipboard: true })).resolves.toEqual({ nodeId: 'node-pdf', webLinkNotice: 'paper_pdf' });
  // A PDF past the prompt size: the link is saved first, and the download waits for the user.
  await expect(save(paper.url, { fromClipboard: true })).resolves.toEqual({
    nodeId: 'node-note', largePdf: { bytes: 180, download: expect.any(Function) } });
  await expect(save(paper.url, { fromClipboard: true })).resolves.toEqual({ nodeId: 'node-note', webLinkNotice: 'unreachable' });
  expect(runtime.persist).toHaveBeenCalledTimes(2);
});
