// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { changed, choose } = vi.hoisted(() => ({ changed: vi.fn(), choose: vi.fn() }));
let root = '';
vi.mock('electron', () => ({ app: {}, dialog: { showOpenDialog: choose } }));
vi.mock('../ipc/boot.js', () => ({ appendBootEvent: vi.fn() }));
vi.mock('../ipc/workspaceContentChangedEvents.js', () => ({ notifyWorkspaceContentChanged: changed }));
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(root, 'app'), app_cache_dir: path.join(root, 'cache'),
  app_config_dir: path.join(root, 'config'), app_log_dir: path.join(root, 'logs'),
  documents_dir: path.join(root, 'Documents')
}) }));

import { upsertNodeSnapshot } from '../../lib/core/database/nodeMutations.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import type {
  NativeKindleBookImportList, NativeKindleBookImportResult, NativeKindleLinkOriginal, NativeKindleLinkPreviewResult
} from '../../lib/platform/nativeKindleImportContract.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { BODY, clipping } from '../database/highlightFileImport.testSupport.js';
import { initializeDatabase } from '../database/migrate.js';
import { selectImportTextFile } from '../ipc/importTextFile.js';
import { handleKindleImportCommand } from '../ipc/kindleImportCommands.js';

import { pickHighlightImportSource } from './highlightImportSession.js';

const call = (command: string, args: Record<string, unknown>) => handleKindleImportCommand({ command, args }, args);
const WINTER = 'The Long Winter (Ann Reed)';
const FILE = clipping('Highlight', '10-11', 'The river froze early that year.', WINTER)
  + clipping('Highlight', '20-21', 'A sentence from another edition.', WINTER)
  + clipping('Highlight', '5-6', 'Water finds its own way.', 'Rivers (Lee)');

function addTopic(nodeId: string, title: string, content = BODY) {
  const at = '2026-10-01T00:00:00.000Z';
  upsertNodeSnapshot(openDatabaseConnection().driver, { anchorLink: null, content, createdAt: at, hostName: 'desktop',
    isTitleManual: true, kind: 'topic', nodeId, parentNodeId: null, position: null, reveal: null, title, updatedAt: at });
}

async function chooseFile(text: string) {
  const file = path.join(root, 'My Clippings.txt');
  await fs.writeFile(file, text);
  choose.mockResolvedValue({ canceled: false, filePaths: [file] });
  const selected = await selectImportTextFile();
  return { file, selected };
}

async function listBooks(text = FILE) {
  const { file } = await chooseFile(text);
  return await call(NATIVE_COMMANDS.loadKindleImportBooks, { file_path: file }) as NativeKindleBookImportList;
}

async function importAll(text = FILE) {
  const list = await listBooks(text);
  if (list.status !== 'ready') throw new Error(list.status);
  return await call(NATIVE_COMMANDS.runKindleBookImport,
    { book_indexes: list.books.map(({ index }) => index), source_id: list.source_id }) as NativeKindleBookImportResult;
}

const topicsNamed = (title: string) => openDatabaseConnection().driver.queryAll<{ deleted_at: string | null; id: string }>(
  'SELECT id, deleted_at FROM nodes WHERE title = ?', [title]);
const children = (id: string) => openDatabaseConnection().driver.queryOne<{ count: number }>(
  'SELECT count(*) AS count FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [id])!.count;

beforeEach(async () => {
  vi.clearAllMocks();
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-kindle-import-'));
  initializeDatabase();
});
afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(root, { recursive: true, force: true });
});

it('tells a file of Kindle highlights from any other text', async () => {
  expect((await chooseFile(FILE)).selected).toEqual([expect.objectContaining({ kindle_clippings: true })]);
  expect((await chooseFile('Just a text.\n==========\nWith a line.')).selected).toEqual([expect.objectContaining({ kind: 'text' })]);
});

it('only reads a file the user has chosen', async () => {
  const file = path.join(root, 'other.txt');
  await fs.writeFile(file, FILE);
  await expect(call(NATIVE_COMMANDS.loadKindleImportBooks, { file_path: file })).rejects.toThrow('not authorized');
});

it('lists the books last read first and imports the chosen ones into topics of their own', async () => {
  addTopic('original', 'The Long Winter');
  const list = await listBooks();
  expect(list).toMatchObject({ first_import: true, status: 'ready', books: [
    { imported_before: false, new_count: 1, title: 'Rivers' }, { imported_before: false, new_count: 2, title: 'The Long Winter' }
  ] });
  expect(await importAll()).toEqual({ added_count: 3, book_count: 2, failed_titles: [], status: 'finished', too_long_count: 0 });
  expect(children('original')).toBe(0);
  const [topic] = topicsNamed('The Long Winter (Kindle)');
  expect(children(topic!.id)).toBe(2);
  expect(changed).toHaveBeenCalledWith(null, { workspaceScope: expect.objectContaining({ nodeIds: expect.arrayContaining([topic!.id]) }) });
  expect(await listBooks()).toEqual({ status: 'nothing_new' });
});

it('shows only what was added to the file and marks the books that were imported before', async () => {
  await importAll(FILE);
  const list = await listBooks(FILE + clipping('Highlight', '30-31', 'Later thought.', WINTER) + clipping('Highlight', '1-2', 'New book.', 'Other (X)'));
  expect(list).toMatchObject({ first_import: false, books: [
    { imported_before: false, title: 'Other' }, { imported_before: true, new_count: 1, title: 'The Long Winter' }
  ] });
});

it('imports the other books when one fails', async () => {
  openDatabaseConnection().driver.execute(`CREATE TRIGGER refuse BEFORE INSERT ON nodes WHEN NEW.title LIKE 'Rivers%'
    BEGIN SELECT RAISE(ABORT, 'refused'); END`);
  expect(await importAll()).toMatchObject({ added_count: 2, book_count: 1, failed_titles: ['Rivers'] });
  expect(topicsNamed('The Long Winter (Kindle)')).toHaveLength(1);
});

it('links a Kindle topic to its original and retires it', async () => {
  addTopic('original', 'The Long Winter');
  addTopic('unrelated', 'Cooking');
  await importAll();
  const nodeId = topicsNamed('The Long Winter (Kindle)')[0]!.id;
  expect(await call(NATIVE_COMMANDS.loadKindleLinkActionState, { node_id: nodeId })).toEqual({ available: true });
  expect(await call(NATIVE_COMMANDS.loadKindleLinkActionState, { node_id: 'original' })).toEqual({ available: false });
  const originals = await call(NATIVE_COMMANDS.listKindleLinkOriginals, { node_id: nodeId, query: '' }) as NativeKindleLinkOriginal[];
  expect(originals).toEqual([{ node_id: 'original', suggested: true, title: 'The Long Winter' }, { node_id: 'unrelated', suggested: false, title: 'Cooking' }]);
  expect(await call(NATIVE_COMMANDS.listKindleLinkOriginals, { node_id: nodeId, query: 'cook' })).toHaveLength(1);
  const preview = await call(NATIVE_COMMANDS.previewKindleLink, { node_id: nodeId, original_node_id: 'original' }) as NativeKindleLinkPreviewResult;
  expect(preview).toMatchObject({ matched_count: 1, status: 'ready', title: 'The Long Winter', unmatched_count: 1 });
  const run = (hash: string) => call(NATIVE_COMMANDS.runKindleLink, { expected_body_hash: hash, node_id: nodeId, original_node_id: 'original' });
  expect(await run('stale')).toEqual({ status: 'target_changed' });
  expect(children(nodeId)).toBe(2);
  expect(await run(preview.status === 'ready' ? preview.body_hash : '')).toEqual({ status: 'linked', topic_trashed: true });
  expect(children('original')).toBe(2);
  expect(topicsNamed('The Long Winter (Kindle)')[0]!.deleted_at).not.toBeNull();
  expect(await listBooks()).toEqual({ status: 'nothing_new' });
});

it('puts a book first whose highlights are in the topic although its title differs', async () => {
  const sentence = 'The lamps along the harbour were lit one after another that evening.';
  addTopic('original', 'Winter, a novel', `${BODY}\n\n${sentence}`);
  await chooseFile(clipping('Highlight', '1-2', 'Nothing of this can be read in that book, ever.', 'Winter novels (X)')
    + clipping('Highlight', '3-4', sentence, 'Lange Nacht (Ann Reed)'));
  const picked = await pickHighlightImportSource('original', null);
  expect(picked).toMatchObject({ source: { books: [{ title: 'Lange Nacht' }, { title: 'Winter novels' }], suggested_book_index: null } });
});
