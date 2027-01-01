import { beforeEach, expect, it, vi } from 'vitest';

const {
  requestEpubImportChoice,
  requestEpubImportReleaseMode,
  runRuntimeTextFileImport,
  setNodeSequentialReading,
  storeRehydrate,
  selectRuntimeImportTextFile
} = vi.hoisted(() => ({
  requestEpubImportChoice: vi.fn(),
  requestEpubImportReleaseMode: vi.fn(),
  runRuntimeTextFileImport: vi.fn(),
  setNodeSequentialReading: vi.fn(),
  storeRehydrate: vi.fn(),
  selectRuntimeImportTextFile: vi.fn()
}));

vi.mock('../../shared/platform/importExecutionRuntimeRepository', () => ({
  runRuntimeTextFileImport,
  selectRuntimeImportTextFile
}));

vi.mock('./epubImportReleaseModeDialogStore', () => ({
  requestEpubImportChoice,
  requestEpubImportReleaseMode
}));

vi.mock('../../store/workspaceStore', () => ({
  useWorkspaceStore: {
    getState: () => ({ setNodeSequentialReading }),
    persist: { rehydrate: storeRehydrate }
  }
}));

import { useKindleImportState } from '../../features/highlightImport/kindleImportRequest';

import { runFormalImportFileFlow } from './formalImportFileFlow';
import { useFormalImportUnsupportedNotice } from './formalImportUnsupportedNotice';
import { resetAppliedImportWorkspacePatches } from './formalImportWorkspacePatch';

beforeEach(() => {
  vi.clearAllMocks();
  resetAppliedImportWorkspacePatches();
  runRuntimeTextFileImport.mockResolvedValue(null);
  storeRehydrate.mockResolvedValue(undefined);
});

it('imports the selected non-EPUB file without opening the release mode dialog', async () => {
  selectRuntimeImportTextFile.mockResolvedValue([{
    content: '# Note',
    fileName: 'note.md',
    filePath: '/tmp/note.md',
    kind: 'markdown'
  }]);

  await runFormalImportFileFlow();

  expect(requestEpubImportReleaseMode).not.toHaveBeenCalled();
  expect(runRuntimeTextFileImport).toHaveBeenCalledWith(undefined, undefined, {
    filePath: '/tmp/note.md'
  });
});

it('notifies import start only after a file is selected', async () => {
  const onImportStarted = vi.fn();
  selectRuntimeImportTextFile.mockResolvedValue(null);

  await runFormalImportFileFlow({ onImportStarted });

  expect(onImportStarted).not.toHaveBeenCalled();

  selectRuntimeImportTextFile.mockResolvedValue([{
    content: '# Note',
    fileName: 'note.md',
    filePath: '/tmp/note.md',
    kind: 'markdown'
  }]);

  await runFormalImportFileFlow({ onImportStarted });

  expect(onImportStarted).toHaveBeenCalledTimes(1);
});

it('imports the selected EPUB before asking for a post-import reading mode', async () => {
  const selectedFile = {
    content: '# Book',
    fileName: 'book.epub',
    filePath: '/tmp/book.epub',
    kind: 'epub'
  };
  selectRuntimeImportTextFile.mockResolvedValue([selectedFile]);
  runRuntimeTextFileImport.mockResolvedValue({ importId: 'import-book', nodeId: 'node-book', resultStatus: 'imported' });
  requestEpubImportReleaseMode.mockResolvedValue('free');

  await runFormalImportFileFlow();

  expect(requestEpubImportReleaseMode).toHaveBeenCalledWith(selectedFile);
  expect(runRuntimeTextFileImport).toHaveBeenCalledWith(undefined, undefined, {
    filePath: '/tmp/book.epub'
  });
  expect(storeRehydrate).toHaveBeenCalledTimes(1);
  expect(setNodeSequentialReading).toHaveBeenCalledWith('node-book', false);
});

it('keeps the imported EPUB when the post-import reading mode dialog is dismissed', async () => {
  selectRuntimeImportTextFile.mockResolvedValue([{
    content: '# Book',
    fileName: 'book.epub',
    filePath: '/tmp/book.epub',
    kind: 'epub'
  }]);
  runRuntimeTextFileImport.mockResolvedValue({ importId: 'import-book', nodeId: 'node-book', resultStatus: 'imported' });
  requestEpubImportReleaseMode.mockResolvedValue(null);

  await expect(runFormalImportFileFlow()).resolves.toEqual({
    importId: 'import-book',
    nodeId: 'node-book',
    resultStatus: 'imported'
  });

  expect(runRuntimeTextFileImport).toHaveBeenCalledWith(undefined, undefined, {
    filePath: '/tmp/book.epub'
  });
  expect(setNodeSequentialReading).not.toHaveBeenCalled();
});

it('imports every selected file and refreshes each successful result before continuing', async () => {
  selectRuntimeImportTextFile.mockResolvedValue([
    { content: '', fileName: 'first.md', filePath: '/tmp/first.md', kind: 'markdown' },
    { content: '', fileName: 'second.txt', filePath: '/tmp/second.txt', kind: 'text' }
  ]);
  runRuntimeTextFileImport
    .mockResolvedValueOnce({ importId: 'batch-first', nodeId: 'first', resultStatus: 'imported' })
    .mockImplementationOnce(async () => {
      expect(storeRehydrate).toHaveBeenCalledTimes(1);
      return { importId: 'batch-second', nodeId: 'second', resultStatus: 'imported' };
    });

  await expect(runFormalImportFileFlow()).resolves.toMatchObject({ importId: 'batch-second' });
  expect(runRuntimeTextFileImport.mock.calls.map((call) => call[2]?.filePath))
    .toEqual(['/tmp/first.md', '/tmp/second.txt']);
  expect(storeRehydrate).toHaveBeenCalledTimes(2);
});

it('continues after an import failure without hiding the failed result', async () => {
  selectRuntimeImportTextFile.mockResolvedValue([
    { content: '', fileName: 'broken.txt', filePath: '/tmp/broken.txt', kind: 'text' },
    { content: '', fileName: 'good.txt', filePath: '/tmp/good.txt', kind: 'text' }
  ]);
  runRuntimeTextFileImport
    .mockResolvedValueOnce({ importId: 'batch-failure', nodeId: null, resultStatus: 'failed' })
    .mockResolvedValueOnce({ importId: 'batch-good', nodeId: 'good', resultStatus: 'imported' });

  await expect(runFormalImportFileFlow()).resolves.toMatchObject({ resultStatus: 'failed' });
  expect(runRuntimeTextFileImport).toHaveBeenCalledTimes(2);
  expect(storeRehydrate).toHaveBeenCalledTimes(1);
});

it('continues to the next EPUB after dismissing the first reading-mode choice', async () => {
  const files = ['first', 'second'].map((name) => ({
    content: '# Book', fileName: `${name}.epub`, filePath: `/tmp/${name}.epub`, kind: 'epub' as const
  }));
  selectRuntimeImportTextFile.mockResolvedValue(files);
  runRuntimeTextFileImport
    .mockResolvedValueOnce({ importId: 'first-book', nodeId: 'first-book', resultStatus: 'imported' })
    .mockResolvedValueOnce({ importId: 'second-book', nodeId: 'second-book', resultStatus: 'imported' });
  requestEpubImportReleaseMode.mockResolvedValueOnce(null).mockResolvedValueOnce('sequential');

  await runFormalImportFileFlow();

  expect(requestEpubImportReleaseMode.mock.calls.map((call) => call[0])).toEqual(files);
  expect(storeRehydrate).toHaveBeenCalledTimes(2);
  expect(setNodeSequentialReading.mock.calls).toEqual([['second-book', true]]);
});

function nestedBook(name: string) {
  return {
    content: '# Book', epubOutlines: [{ depth: null, rows: [] }, { depth: 1 as const, rows: [] }],
    fileName: `${name}.epub`, filePath: `/tmp/${name}.epub`, kind: 'epub' as const
  };
}

it('asks how to split a nested EPUB before writing it and applies both choices', async () => {
  selectRuntimeImportTextFile.mockResolvedValue([nestedBook('book')]);
  requestEpubImportChoice.mockImplementation(async () => {
    expect(runRuntimeTextFileImport).not.toHaveBeenCalled();
    return { mode: 'sequential', splitDepth: 1 };
  });
  runRuntimeTextFileImport.mockResolvedValue({ importId: 'import-book', nodeId: 'node-book', resultStatus: 'imported' });

  await runFormalImportFileFlow();

  expect(runRuntimeTextFileImport).toHaveBeenCalledWith(undefined, undefined, {
    epubSplitDepth: 1, filePath: '/tmp/book.epub'
  });
  expect(setNodeSequentialReading).toHaveBeenCalledWith('node-book', true);
  expect(requestEpubImportReleaseMode).not.toHaveBeenCalled();
});

it('writes nothing for a cancelled nested EPUB and still imports the next one', async () => {
  selectRuntimeImportTextFile.mockResolvedValue([nestedBook('first'), nestedBook('second')]);
  requestEpubImportChoice.mockResolvedValueOnce(null).mockResolvedValueOnce({ mode: 'free', splitDepth: null });
  runRuntimeTextFileImport.mockResolvedValue({ importId: 'second', nodeId: 'second', resultStatus: 'imported' });

  await runFormalImportFileFlow();

  expect(runRuntimeTextFileImport.mock.calls.map((call) => call[2])).toEqual([{ filePath: '/tmp/second.epub' }]);
  expect(setNodeSequentialReading.mock.calls).toEqual([['second', false]]);
});

it('passes the whole-book choice, which is depth zero, to the import', async () => {
  selectRuntimeImportTextFile.mockResolvedValue([nestedBook('book')]);
  requestEpubImportChoice.mockResolvedValue({ mode: 'free', splitDepth: 0 });

  await runFormalImportFileFlow();

  expect(runRuntimeTextFileImport).toHaveBeenCalledWith(undefined, undefined, {
    epubSplitDepth: 0, filePath: '/tmp/book.epub'
  });
});

it('carries the skipped images of every selected file on the returned result', async () => {
  selectRuntimeImportTextFile.mockResolvedValue(['first', 'second'].map(name => (
    { content: '', fileName: `${name}.md`, filePath: `/tmp/${name}.md`, kind: 'markdown' })));
  const skipped = (name: string) => [{ images: [], sourceName: name, suggestPackage: true }];
  runRuntimeTextFileImport
    .mockResolvedValueOnce({ importId: 'a', nodeId: null, resultStatus: 'degraded', skippedImages: skipped('first.md') })
    .mockResolvedValueOnce({ importId: 'b', nodeId: null, resultStatus: 'degraded', skippedImages: skipped('second.md') });

  await expect(runFormalImportFileFlow()).resolves.toMatchObject({
    importId: 'b', skippedImages: [...skipped('first.md'), ...skipped('second.md')]
  });
});

it('names the unsupported files and still imports the others', async () => {
  const onImportStarted = vi.fn();
  selectRuntimeImportTextFile.mockResolvedValue([{ fileName: 'book.azw3', unsupported: true }]);
  await expect(runFormalImportFileFlow({ onImportStarted })).resolves.toBeNull();
  expect(onImportStarted).not.toHaveBeenCalled();
  expect(useFormalImportUnsupportedNotice.getState()).toMatchObject({ entry: 'file', names: ['book.azw3'] });

  selectRuntimeImportTextFile.mockResolvedValue([
    { fileName: 'book.mobi', unsupported: true },
    { content: '', fileName: 'note.md', filePath: '/tmp/note.md', kind: 'markdown' }
  ]);
  await runFormalImportFileFlow();
  expect(runRuntimeTextFileImport).toHaveBeenCalledTimes(1);
  expect(useFormalImportUnsupportedNotice.getState().names).toEqual(['book.mobi']);
});

it('imports the other files first and then asks which books of the Kindle file to import', async () => {
  useKindleImportState.setState({ files: [] });
  selectRuntimeImportTextFile.mockResolvedValue([{ fileName: 'My Clippings.txt', filePath: '/My Clippings.txt', kindleClippings: true }]);
  expect(await runFormalImportFileFlow()).toBeNull();
  expect(runRuntimeTextFileImport).not.toHaveBeenCalled();
  expect(useKindleImportState.getState().files).toEqual(['/My Clippings.txt']);
});

it('refuses a Kindle file where a book is asked for', async () => {
  useKindleImportState.setState({ files: [] });
  selectRuntimeImportTextFile.mockResolvedValue([{ fileName: 'My Clippings.txt', filePath: '/My Clippings.txt', kindleClippings: true }]);
  await runFormalImportFileFlow({ refuseKindleClippings: true });
  expect(useKindleImportState.getState().files).toEqual([]);
  expect(useFormalImportUnsupportedNotice.getState().names).toEqual(['My Clippings.txt']);
});
