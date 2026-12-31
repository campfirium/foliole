// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

const { readFile, runPreparedImport, showOpenDialog } = vi.hoisted(() => ({
  readFile: vi.fn(),
  runPreparedImport: vi.fn(),
  showOpenDialog: vi.fn()
}));

const { notifyManagedInboxUpdated } = vi.hoisted(() => ({
  notifyManagedInboxUpdated: vi.fn()
}));

vi.mock('electron', () => ({
  dialog: { showOpenDialog }
}));

vi.mock('node:fs/promises', () => ({
  default: { readFile },
  readFile
}));

vi.mock('../database/importPipeline.js', () => ({
  recordPreparedImportFailure: vi.fn(),
  runPreparedImport
}));

vi.mock('../import/managedInboxEvents.js', () => ({
  notifyManagedInboxUpdated
}));

import { resetImportPathAuthorizationForTests } from './importPathAuthorization.js';
import { runTextFileImport, selectImportTextFile } from './importTextFile.js';

const DEGRADED_HTML =
  '<table><tr><th>Name</th><th>Value</th></tr><tr><td>Alpha</td><td>Beta</td></tr></table><iframe src="https://example.com/embed"></iframe>';
const DEGRADED_HTML_MARKDOWN =
  '| Name | Value |\n| --- | --- |\n| Alpha | Beta |\n\n[Embedded iframe: https://example.com/embed]';

beforeEach(() => {
  vi.clearAllMocks();
  resetImportPathAuthorizationForTests();
  showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/tmp/inbox.html'] });
  readFile.mockImplementation(async (_filePath: string, encoding?: string) => {
    const content = '<h2>Imported</h2><p><strong>Bold</strong> text</p>';
    return encoding ? content : Buffer.from(content);
  });
  runPreparedImport.mockReturnValue({
    contentFingerprint: 'content-fingerprint',
    degradedReason: null,
    duplicateSemantic: 'new',
    failureReason: null,
    importId: 'import-1',
    importedAt: '2026-03-22T12:00:00.000Z',
    nodeId: 'node-import-1',
    provider: 'desktop_text_file',
    resultStatus: 'imported',
    sourceFingerprint: 'source-fingerprint',
    sourceKind: 'html',
    sourceLocator: '/tmp/inbox.html',
    sourceName: 'inbox.html'
  });
});

it('returns the selected HTML file without preloading the full content', async () => {
  readFile.mockResolvedValue(Buffer.from(DEGRADED_HTML));

  await expect(selectImportTextFile()).resolves.toEqual([{
    content: '',
    file_name: 'inbox.html',
    file_path: '/tmp/inbox.html',
    kind: 'html'
  }]);
  expect(readFile).not.toHaveBeenCalled();
});

it('preserves every selected chapter through the manual file selection entry', async () => {
  showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/tmp/first.md', '/tmp/second.txt'] });
  await expect(selectImportTextFile()).resolves.toEqual([
    { content: '', file_name: 'first.md', file_path: '/tmp/first.md', kind: 'markdown' },
    { content: '', file_name: 'second.txt', file_path: '/tmp/second.txt', kind: 'text' }
  ]);
  expect(readFile).not.toHaveBeenCalled();
});

it.each([
  { canceled: true, filePaths: ['/tmp/ignored.md'] },
  { canceled: false, filePaths: [] }
])('does not import when selection is canceled or empty: %j', async (selection) => {
  showOpenDialog.mockResolvedValue(selection);
  await expect(selectImportTextFile()).resolves.toBeNull();
  expect(readFile).not.toHaveBeenCalled();
  expect(runPreparedImport).not.toHaveBeenCalled();
});

it('marks HTML file imports as degraded when conversion had to fall back', async () => {
  readFile.mockResolvedValue(Buffer.from(DEGRADED_HTML));
  runPreparedImport.mockReturnValue({
    contentFingerprint: 'content-fingerprint',
    degradedReason: 'HTML conversion degraded: embedded content',
    duplicateSemantic: 'new',
    failureReason: null,
    importId: 'import-2',
    importedAt: '2026-03-22T12:05:00.000Z',
    nodeId: 'node-import-2',
    provider: 'desktop_text_file',
    resultStatus: 'degraded',
    sourceFingerprint: 'source-fingerprint',
    sourceKind: 'html',
    sourceLocator: '/tmp/inbox.html',
    sourceName: 'inbox.html'
  });

  await expect(runTextFileImport()).resolves.toEqual({
    content_fingerprint: 'content-fingerprint',
    degraded_reason: 'HTML conversion degraded: embedded content',
    duplicate_semantic: 'new',
    failure_reason: null,
    import_id: 'import-2',
    imported_at: '2026-03-22T12:05:00.000Z',
    node_id: 'node-import-2',
    provider: 'desktop_text_file',
    result_status: 'degraded',
    source_fingerprint: 'source-fingerprint',
    source_kind: 'html',
    source_locator: '/tmp/inbox.html',
    source_name: 'inbox.html'
  });

  expect(runPreparedImport).toHaveBeenCalledWith(
    expect.objectContaining({
      content: DEGRADED_HTML_MARKDOWN,
      degradedReason: 'HTML conversion degraded: embedded content',
      sourceKind: 'html',
      sourceLocator: '/tmp/inbox.html',
      sourceName: 'inbox.html'
    })
  );
});

it('supports adopting markdown highlight markers during import', async () => {
  readFile.mockResolvedValue(Buffer.from('Use ==important== text'));

  await expect(runTextFileImport(undefined, { highlight_policy: 'adopt' })).resolves.toEqual({
    content_fingerprint: 'content-fingerprint',
    degraded_reason: null,
    duplicate_semantic: 'new',
    failure_reason: null,
    import_id: 'import-1',
    imported_at: '2026-03-22T12:00:00.000Z',
    node_id: 'node-import-1',
    provider: 'desktop_text_file',
    result_status: 'imported',
    source_fingerprint: 'source-fingerprint',
    source_kind: 'html',
    source_locator: '/tmp/inbox.html',
    source_name: 'inbox.html'
  });

  expect(runPreparedImport).toHaveBeenCalledWith(
    expect.objectContaining({
      content: 'Use important text',
      matchedHighlights: [{ content: 'important', label: null }]
    })
  );
});

it('imports every selected file and returns the last import result', async () => {
  showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/tmp/first.md', '/tmp/second.md'] });
  runPreparedImport
    .mockReturnValueOnce({
      contentFingerprint: 'content-fingerprint-1',
      degradedReason: null,
      duplicateSemantic: 'new',
      failureReason: null,
      importId: 'import-1',
      importedAt: '2026-03-22T12:00:00.000Z',
      nodeId: 'node-import-1',
      provider: 'desktop_text_file',
      resultStatus: 'imported',
      sourceFingerprint: 'source-fingerprint-1',
      sourceKind: 'markdown',
      sourceLocator: '/tmp/first.md',
      sourceName: 'first.md'
    })
    .mockReturnValueOnce({
      contentFingerprint: 'content-fingerprint-2',
      degradedReason: null,
      duplicateSemantic: 'new',
      failureReason: null,
      importId: 'import-2',
      importedAt: '2026-03-22T12:01:00.000Z',
      nodeId: 'node-import-2',
      provider: 'desktop_text_file',
      resultStatus: 'imported',
      sourceFingerprint: 'source-fingerprint-2',
      sourceKind: 'markdown',
      sourceLocator: '/tmp/second.md',
      sourceName: 'second.md'
    });

  await expect(runTextFileImport()).resolves.toEqual({
    content_fingerprint: 'content-fingerprint-2',
    degraded_reason: null,
    duplicate_semantic: 'new',
    failure_reason: null,
    import_id: 'import-2',
    imported_at: '2026-03-22T12:01:00.000Z',
    node_id: 'node-import-2',
    provider: 'desktop_text_file',
    result_status: 'imported',
    source_fingerprint: 'source-fingerprint-2',
    source_kind: 'markdown',
    source_locator: '/tmp/second.md',
    source_name: 'second.md'
  });

  expect(runPreparedImport).toHaveBeenCalledTimes(2);
  expect(notifyManagedInboxUpdated).toHaveBeenCalledTimes(1);
  expect(notifyManagedInboxUpdated.mock.calls[0]?.[0]).toBe('import-2');
});

it('names an unsupported file and still offers the supported ones chosen with it', async () => {
  showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/tmp/book.azw3', '/tmp/first.md', '/tmp/no-extension'] });
  await expect(selectImportTextFile()).resolves.toEqual([
    { file_name: 'book.azw3', unsupported: true },
    { content: '', file_name: 'first.md', file_path: '/tmp/first.md', kind: 'markdown' },
    { file_name: 'no-extension', unsupported: true }
  ]);
});
