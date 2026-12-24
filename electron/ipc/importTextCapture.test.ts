// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

const { notifyManagedInboxUpdated, runPreparedImport, runWebLinkImport } = vi.hoisted(() => ({
  runWebLinkImport: vi.fn(),
  notifyManagedInboxUpdated: vi.fn(),
  runPreparedImport: vi.fn(() => ({
    contentFingerprint: 'content-fp',
    degradedReason: null,
    duplicateSemantic: 'new',
    failureReason: null,
    importId: 'import-1',
    importedAt: '2026-06-08T00:00:00.000Z',
    nodeId: 'node-1',
    provider: 'desktop_text_file',
    resultStatus: 'imported',
    sourceFingerprint: 'source-fp',
    sourceKind: 'text',
    sourceLocator: 'capture://text/2026-06-08T00:00:00.000Z',
    sourceName: 'quick thought'
  }))
}));

vi.mock('../database/importPipeline.js', () => ({ runPreparedImport }));
vi.mock('../import/managedInboxEvents.js', () => ({ notifyManagedInboxUpdated }));
vi.mock('../import/webLinkImport.js', () => ({ runWebLinkImport }));

import { runTextCaptureToInbox } from './importTextCapture.js';

beforeEach(() => {
  vi.clearAllMocks();
});

it('imports typed capture text into Inbox and notifies the managed Inbox', async () => {
  const result = await runTextCaptureToInbox('  quick thought  ');

  expect(result).toMatchObject({ import_id: 'import-1', node_id: 'node-1' });
  expect(runPreparedImport).toHaveBeenCalledWith(expect.objectContaining({
    content: 'quick thought',
    sourceLocator: expect.stringMatching(/^capture:\/\/text\//),
    sourceName: 'quick thought'
  }));
  expect(notifyManagedInboxUpdated.mock.calls[0]?.[0]).toBe('import-1');
});

it('names long typed capture text from a truncated content preview', async () => {
  await runTextCaptureToInbox('This is a long typed capture that should become a compact topic title with an ellipsis.');

  expect(runPreparedImport).toHaveBeenCalledWith(expect.objectContaining({
    sourceName: 'This is a long typed capture that should become...'
  }));
});

it('ignores empty typed capture text', async () => {
  await expect(runTextCaptureToInbox('   ')).resolves.toBeNull();
  expect(runPreparedImport).not.toHaveBeenCalled();
  expect(notifyManagedInboxUpdated).not.toHaveBeenCalled();
});

it('imports the page behind a typed link instead of saving the link as text', async () => {
  runWebLinkImport.mockResolvedValue({ kind: 'imported', result: { import_id: 'import-web', node_id: 'node-web', node_mutation_patch: null } });

  await expect(runTextCaptureToInbox(' https://blog.example/posts/reading ')).resolves.toMatchObject({ node_id: 'node-web' });
  expect(runWebLinkImport).toHaveBeenCalledWith('https://blog.example/posts/reading', undefined);
  expect(runPreparedImport).not.toHaveBeenCalled();
  expect(notifyManagedInboxUpdated.mock.calls[0]?.[0]).toBe('import-web');
});

it('saves typed text that only mentions a link without fetching', async () => {
  await runTextCaptureToInbox('Read later: https://blog.example/posts/reading');

  expect(runWebLinkImport).not.toHaveBeenCalled();
  expect(runPreparedImport).toHaveBeenCalledTimes(1);
});
