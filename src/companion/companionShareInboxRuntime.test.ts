import { beforeEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  acknowledge: vi.fn(),
  load: vi.fn(),
  native: vi.fn(),
  paper: vi.fn(),
  persist: vi.fn(),
  web: vi.fn()
}));

vi.mock('../shared/platform/companion/shareInbox', () => ({
  acknowledgeCompanionShare: runtime.acknowledge,
  FolioleCompanionShareInbox: { addListener: vi.fn() },
  loadPendingCompanionShares: runtime.load
}));
vi.mock('./companionCaptureTextActions', () => ({ persistCompanionCapturedText: runtime.persist }));
vi.mock('../shared/platform/companionWorkspaceRuntimeRepository', () => ({ isAvailableNativeCompanionRuntime: runtime.native }));
vi.mock('../shared/platform/companion/runtime/companionWebLinkImport', () => ({ importCompanionWebLink: runtime.web }));
vi.mock('./companionWebLinkPaper', () => ({ importCompanionPaperPdf: runtime.paper,
  pendingLargeCompanionPaperPdf: (_outcome: unknown, bytes: number | null) => ({ bytes, download: async () => null }) }));

import { consumeCompanionShareInbox } from './companionShareInboxRuntime';

beforeEach(() => vi.clearAllMocks());

it('persists each native delivery before acknowledging it', async () => {
  const snapshot = { nodesById: {} } as never;
  const nextSnapshot = { nodesById: { saved: {} } } as never;
  runtime.load.mockResolvedValue([{ delivery_id: '00000000-0000-4000-8000-000000000001',
    received_at: '2026-09-21T00:00:00.000Z', parts: [
      { kind: 'title', value: 'Title' }, { kind: 'url', value: 'https://example.org' }
    ] }]);
  runtime.persist.mockResolvedValue({ nodeId: 'node-share', snapshot: nextSnapshot });
  const refreshAfterMutation = vi.fn(async () => undefined);

  await consumeCompanionShareInbox({
    bootstrapState: { device_id: 'device' }, refreshAfterMutation,
    state: { workspace_snapshot: snapshot }
  });

  expect(runtime.persist).toHaveBeenCalledWith(expect.objectContaining({
    nodeId: 'node-share-00000000-0000-4000-8000-000000000001',
    preserveBoundaryWhitespace: true,
    text: 'Title\n\nhttps://example.org',
    versionId: 'ver_share_00000000-0000-4000-8000-000000000001'
  }));
  expect(refreshAfterMutation).toHaveBeenCalledWith(nextSnapshot);
  expect(runtime.acknowledge).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001');
  expect(refreshAfterMutation.mock.invocationCallOrder[0]!)
    .toBeLessThan(runtime.acknowledge.mock.invocationCallOrder[0]!);
});

it('leaves the native item pending when persistence fails', async () => {
  runtime.load.mockResolvedValue([{ delivery_id: '00000000-0000-4000-8000-000000000002',
    received_at: '2026-09-21T00:00:00.000Z', parts: [{ kind: 'text', value: 'Note' }] }]);
  runtime.persist.mockRejectedValue(new Error('storage unavailable'));

  await expect(consumeCompanionShareInbox({
    bootstrapState: { device_id: 'device' }, refreshAfterMutation: vi.fn(),
    state: { workspace_snapshot: {} as never }
  })).rejects.toThrow('storage unavailable');
  expect(runtime.acknowledge).not.toHaveBeenCalled();
});

it('reports the oversized share while acknowledging a later valid share', async () => {
  const oversized = { delivery_id: '00000000-0000-4000-8000-000000000002',
    received_at: '2026-09-21T00:00:00.000Z', parts: [{ kind: 'text', value: '中'.repeat(349_526) }] };
  const valid = { ...oversized, delivery_id: '00000000-0000-4000-8000-000000000003',
    parts: [{ kind: 'text', value: 'Short note' }] };
  runtime.load.mockResolvedValue([oversized, valid]);
  runtime.persist.mockResolvedValue({ snapshot: {} });

  await expect(consumeCompanionShareInbox({
    bootstrapState: { device_id: 'device' }, refreshAfterMutation: vi.fn(),
    state: { workspace_snapshot: {} as never }
  })).rejects.toThrow('text_body_too_large');
  expect(runtime.persist).toHaveBeenCalledTimes(1);
  expect(runtime.persist).toHaveBeenCalledWith(expect.objectContaining({ text: 'Short note' }));
  expect(runtime.acknowledge.mock.calls).toEqual([[valid.delivery_id]]);
});

const linkShare = (id: string, parts: { kind: 'text' | 'title' | 'url'; value: string }[]) => ({
  delivery_id: `00000000-0000-4000-8000-00000000000${id}`, received_at: '2026-12-17T00:00:00.000Z', parts
});
const workspace = () => ({
  bootstrapState: { device_id: 'device' }, refreshAfterMutation: vi.fn(async () => undefined),
  state: { workspace_snapshot: {} as never }
});

it('brings in the page of a shared web address and acknowledges the share only after it is saved', async () => {
  runtime.native.mockReturnValue(true);
  runtime.load.mockResolvedValue([linkShare('4', [
    { kind: 'title', value: 'Mamba' }, { kind: 'url', value: 'https://arxiv.org/abs/2312.00752' },
    { kind: 'text', value: 'https://arxiv.org/abs/2312.00752' }
  ])]);
  runtime.web.mockResolvedValue({ kind: 'imported', nodeId: 'node-page' });
  const target = workspace();

  await expect(consumeCompanionShareInbox(target)).resolves.toEqual({ largePdfs: [], webLinkNotice: undefined });

  expect(runtime.web).toHaveBeenCalledWith('https://arxiv.org/abs/2312.00752');
  expect(runtime.persist).not.toHaveBeenCalled();
  expect(target.refreshAfterMutation.mock.invocationCallOrder[0]!)
    .toBeLessThan(runtime.acknowledge.mock.invocationCallOrder[0]!);
  expect(runtime.acknowledge).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000004');
});

it('keeps a page that cannot be brought in as its link, and says why', async () => {
  runtime.native.mockReturnValue(true);
  runtime.load.mockResolvedValue([linkShare('5', [{ kind: 'url', value: 'https://www.zhihu.com/question/1' }])]);
  runtime.web.mockResolvedValue({ kind: 'fallback', reason: 'blocked' });
  runtime.persist.mockResolvedValue({ nodeId: 'node-share', snapshot: {} });

  await expect(consumeCompanionShareInbox(workspace())).resolves.toEqual({ largePdfs: [], webLinkNotice: 'blocked' });
  expect(runtime.persist).toHaveBeenCalledWith(expect.objectContaining({ text: 'https://www.zhihu.com/question/1' }));
  expect(runtime.acknowledge).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000005');
});

it('leaves the share queued when bringing in the page fails, so it runs again', async () => {
  runtime.native.mockReturnValue(true);
  runtime.load.mockResolvedValue([linkShare('6', [{ kind: 'url', value: 'https://example.org/post' }])]);
  runtime.web.mockRejectedValue(new Error('storage unavailable'));

  await expect(consumeCompanionShareInbox(workspace())).rejects.toThrow('storage unavailable');
  expect(runtime.acknowledge).not.toHaveBeenCalled();
});

it('saves a share with other words or several addresses as text', async () => {
  runtime.native.mockReturnValue(true);
  runtime.load.mockResolvedValue([
    linkShare('7', [{ kind: 'text', value: 'Read this https://example.org/post' }]),
    linkShare('8', [{ kind: 'url', value: 'https://example.org/a' }, { kind: 'text', value: 'https://example.org/b' }])
  ]);
  runtime.persist.mockResolvedValue({ nodeId: 'node-share', snapshot: {} });

  await consumeCompanionShareInbox(workspace());
  expect(runtime.web).not.toHaveBeenCalled();
  expect(runtime.persist).toHaveBeenCalledTimes(2);
});

it('imports the PDF of a shared paper with no web version, and keeps the share queued when saving it fails', async () => {
  runtime.native.mockReturnValue(true);
  const paper = { kind: 'paper', paper: { id: '2405.00007', version: null }, url: 'https://arxiv.org/abs/2405.00007' };
  runtime.web.mockResolvedValue(paper);
  runtime.load.mockResolvedValue([linkShare('9', [{ kind: 'url', value: 'https://arxiv.org/abs/2405.00007' }])]);
  runtime.paper.mockResolvedValueOnce({ nodeId: 'node-pdf', webLinkNotice: 'paper_pdf' });
  await expect(consumeCompanionShareInbox(workspace())).resolves.toEqual({ largePdfs: [], webLinkNotice: 'paper_pdf' });
  expect(runtime.persist).not.toHaveBeenCalled();
  expect(runtime.acknowledge).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000009');

  runtime.acknowledge.mockClear();
  runtime.paper.mockResolvedValueOnce({ error: 'save-failed' });
  await expect(consumeCompanionShareInbox(workspace())).rejects.toThrow('save-failed');
  expect(runtime.acknowledge).not.toHaveBeenCalled();

  runtime.paper.mockResolvedValueOnce({ fallback: 'too_large', bytes: null });
  runtime.persist.mockResolvedValue({ nodeId: 'node-share', snapshot: {} });
  await expect(consumeCompanionShareInbox(workspace())).resolves.toEqual({
    largePdfs: [{ bytes: null, download: expect.any(Function) }], webLinkNotice: undefined });
  expect(runtime.acknowledge).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000009');
  expect(runtime.persist).toHaveBeenCalledWith(expect.objectContaining({ text: 'https://arxiv.org/abs/2405.00007' }));
});
