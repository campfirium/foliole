// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

const { clipboard, notifyManagedInboxUpdated, runPreparedImport, runWebLinkImport } = vi.hoisted(() => ({
  clipboard: {
    readHTML: vi.fn(() => ''),
    readImage: vi.fn(() => ({ isEmpty: () => true })),
    readText: vi.fn(() => '')
  },
  notifyManagedInboxUpdated: vi.fn(),
  runPreparedImport: vi.fn(),
  runWebLinkImport: vi.fn()
}));

vi.mock('../clipboardAccess.js', () => ({ electronClipboardAccess: clipboard }));
vi.mock('./clipboardFilePaths.js', () => ({ collectClipboardFilePaths: vi.fn(async () => []) }));
vi.mock('../database/importPipeline.js', () => ({ runPreparedImport }));
vi.mock('../import/managedInboxEvents.js', () => ({ notifyManagedInboxUpdated }));
vi.mock('../import/webLinkImport.js', () => ({ runWebLinkImport }));

import { runClipboardImport } from './importClipboard.js';

const URL_TEXT = 'https://blog.example/posts/reading';

beforeEach(() => {
  vi.clearAllMocks();
  clipboard.readHTML.mockReturnValue('');
  clipboard.readText.mockReturnValue('');
  runPreparedImport.mockImplementation((prepared: { content: string; sourceKind: string; sourceLocator: string; sourceName: string }) => ({
    contentFingerprint: 'c', degradedReason: null, duplicateSemantic: 'new', failureReason: null, importId: 'import-text',
    importedAt: '2026-12-17T00:00:00.000Z', nodeId: 'node-text', provider: 'desktop_text_file', resultStatus: 'imported',
    sourceFingerprint: 's', sourceKind: prepared.sourceKind, sourceLocator: prepared.sourceLocator, sourceName: prepared.sourceName
  }));
});

it('imports the page behind a copied link instead of saving the link as text', async () => {
  clipboard.readText.mockReturnValue(URL_TEXT);
  clipboard.readHTML.mockReturnValue(`<a href="${URL_TEXT}">Reading in pieces</a>`);
  runWebLinkImport.mockResolvedValue({ kind: 'imported', result: { import_id: 'import-web', node_id: 'node-web', node_mutation_patch: null } });

  await expect(runClipboardImport()).resolves.toMatchObject({ import_id: 'import-web', node_id: 'node-web' });
  expect(runWebLinkImport).toHaveBeenCalledWith(URL_TEXT, undefined);
  expect(runPreparedImport).not.toHaveBeenCalled();
  expect(notifyManagedInboxUpdated.mock.calls[0]?.[0]).toBe('import-web');
});

it('keeps the link as a note and says why when the page gives no article', async () => {
  clipboard.readText.mockReturnValue(URL_TEXT);
  clipboard.readHTML.mockReturnValue(`<a href="${URL_TEXT}">Reading in pieces</a>`);
  runWebLinkImport.mockResolvedValue({ fallback: { reason: 'blocked', status: 403 }, kind: 'fallback' });

  await expect(runClipboardImport()).resolves.toMatchObject({
    node_id: 'node-text',
    web_link_fallback: { reason: 'blocked', status: 403, url: URL_TEXT }
  });
  expect(runPreparedImport).toHaveBeenCalledWith(expect.objectContaining({ content: URL_TEXT, sourceKind: 'text' }));
});

it('saves text that only mentions a link as text without fetching', async () => {
  clipboard.readText.mockReturnValue(`Read this later: ${URL_TEXT}`);

  await expect(runClipboardImport()).resolves.toMatchObject({ node_id: 'node-text' });
  expect(runWebLinkImport).not.toHaveBeenCalled();
});
