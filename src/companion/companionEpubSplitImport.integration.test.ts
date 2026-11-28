// @vitest-environment node
import { File } from 'node:buffer';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTestZip } from '../../electron/ipc/testZipBuilder';
import type { NativeCompanionFramedFileRequest } from '../../lib/platform/nativeCompanionFramedFilesContract';
import { createSearchLibrary, reopenSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { companionAttachmentNativeFiles } from '../shared/platform/companion/sync/framed/companionAttachmentNativeFiles.testSupport';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';
import type { ChooseEpubSplit, SelectedEpubSplitChoice } from '../shared/platform/import/selectedEpubImport';

import { createCompanionFileImportHandler } from './companionFileImportActions';

const native = vi.hoisted(() => ({ access: null as null | ((input: NativeCompanionFramedFileRequest) => Promise<unknown>) }));
vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: () => ({
    ...createCompanionNativeSyncStub(), accessFramedSyncFile: async (input: NativeCompanionFramedFileRequest) =>
      (input.operation === 'remove' ? {} : native.access!(input))
  }) };
});
let library: Awaited<ReturnType<typeof createSearchLibrary>>;
let directory: string;
beforeEach(async () => {
  library = await createSearchLibrary(0);
  directory = path.join(library.root, 'attachments'); await mkdir(directory);
  native.access = companionAttachmentNativeFiles(directory);
});
afterEach(async () => { await library.close(); });

const TITLES = ['Part', 'Chapter', 'Section', 'Detail'];

/** One branch four levels deep, one page per level. */
function nestedBook(filler = '') {
  const nav = TITLES.reduceRight((inner, title, index) =>
    `<ol><li><a href="p${index}.xhtml">${title}</a>${inner}</li></ol>`, '');
  return createTestZip([
    { name: 'mimetype', content: 'application/epub+zip' },
    { name: 'META-INF/container.xml', content: '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>' },
    { name: 'OPS/book.opf', content: `<package><metadata><dc:title>Nested Book</dc:title></metadata><manifest>
      ${TITLES.map((_, index) => `<item id="p${index}" href="p${index}.xhtml" media-type="application/xhtml+xml"/>`).join('')}
      <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      </manifest><spine>${TITLES.map((_, index) => `<itemref idref="p${index}"/>`).join('')}</spine></package>` },
    { name: 'OPS/nav.xhtml', content: `<html><body><nav epub:type="toc">${nav}</nav></body></html>` },
    ...TITLES.map((title, index) => ({ name: `OPS/p${index}.xhtml`, compression: 'deflate' as const,
      content: `<html><body><h1>${title}</h1><p>Body of ${title}.</p><p>${filler}</p></body></html>` }))
  ]);
}

function importFiles(choose: ChooseEpubSplit, files: readonly string[] = ['Book.epub'], bytes = nestedBook(), signal?: AbortSignal) {
  return createCompanionFileImportHandler({
    refreshAfterMutation: async () => (await loadCompanionWorkspaceSyncState()).workspace_snapshot
  })(files.map((name) => new File([Uint8Array.from(bytes)], name)), signal, choose);
}
const answer = (choice: SelectedEpubSplitChoice | null) => vi.fn<ChooseEpubSplit>(async () => choice);
const titles = () => library.database.prepare("SELECT title FROM nodes WHERE kind='topic' ORDER BY rowid").all()
  .map((row) => (row as { title: string }).title);
const count = (table: string) => (library.database.prepare(`SELECT count(*) AS count FROM ${table}`).get() as { count: number }).count;

it.each([
  [null, ['Nested Book', ...TITLES]],
  [0, ['Nested Book']],
  [1, ['Nested Book', 'Part']],
  [2, ['Nested Book', 'Part', 'Chapter']],
  [3, ['Nested Book', 'Part', 'Chapter', 'Section']]
] as const)('writes the book split to level %s with the reading mode chosen beforehand', async (splitDepth, expected) => {
  const choose = answer({ mode: 'sequential', splitDepth });
  const result = await importFiles(choose);
  if (!('nodeId' in result)) throw new Error('Book import failed');

  expect(choose.mock.calls[0]?.[1].map((outline) => outline.depth)).toEqual([null, 0, 1, 2, 3]);
  expect(titles().sort()).toEqual([...expected].sort());
  expect(result.epubReadingModes).toBeUndefined();
  expect((await loadCompanionWorkspaceSyncState()).workspace_snapshot!.nodesById[result.nodeId]!.sequentialReadingEnabled).toBe(true);
  const bodies = library.database.prepare('SELECT * FROM nodes').all();
  expect(JSON.stringify(bodies)).toContain('Nested Book');
});

it('marks the branch that stays split because it is too long, and imports it that way', async () => {
  const choose = answer({ mode: 'free', splitDepth: 1 });
  await importFiles(choose, ['Long.epub'], nestedBook('word '.repeat(130_000)));

  const levelOne = choose.mock.calls[0]![1].find((outline) => outline.depth === 1)!;
  expect(levelOne.rows[0]).toMatchObject({ autoSplit: true, title: 'Part' });
  expect(titles()).toHaveLength(levelOne.rows.length + 1);
  expect(titles().length).toBeGreaterThan(2);
});

it('writes nothing and reports no error when the reader cancels', async () => {
  expect(await importFiles(answer(null))).toEqual({ cancelled: true });
  expect(titles()).toEqual([]);
  expect(count('import_runs')).toBe(0);
  expect(await readdir(directory)).toEqual([]);
});

it('treats leaving the import while it waits as a cancel', async () => {
  const controller = new AbortController();
  const result = await importFiles(vi.fn<ChooseEpubSplit>(async () => { controller.abort(); return null; }),
    ['Book.epub'], nestedBook(), controller.signal);
  expect(result).toEqual({ cancelled: true });
  expect(count('import_runs')).toBe(0);
});

it('drops the book if the library changed while the question was open', async () => {
  const result = await importFiles(vi.fn<ChooseEpubSplit>(async () => {
    await reopenSearchLibrary(library.root, '2026-11-29T09:00:00Z');
    return { mode: 'free', splitDepth: 1 };
  }));
  expect(result).toEqual({ error: 'save-failed' });
  expect(await readdir(directory)).toEqual([]);
});

it('asks once per book before writing it, and a cancelled book does not stop the others', async () => {
  const written: number[] = [];
  const choose = vi.fn<ChooseEpubSplit>(async (fileName) => {
    written.push(count('import_runs'));
    return fileName === 'First.epub' ? null : { mode: 'free', splitDepth: 0 };
  });
  const result = await importFiles(choose, ['First.epub', 'Second.epub', 'Third.epub']);

  expect(choose.mock.calls.map((call) => call[0])).toEqual(['First.epub', 'Second.epub', 'Third.epub']);
  expect(written).toEqual([0, 0, 1]);
  expect(result).toHaveProperty('nodeId');
  expect(result).not.toHaveProperty('failedFileCount');
  expect(count('import_runs')).toBe(2);
});
