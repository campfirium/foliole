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
  NativeHighlightImportPick, NativeHighlightImportPreviewResult, NativeHighlightImportRunResult
} from '../../lib/platform/nativeHighlightImportContract.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { BODY, clipping } from '../database/highlightFileImport.testSupport.js';
import { initializeDatabase } from '../database/migrate.js';
import { handleHighlightImportCommand } from '../ipc/highlightImportCommands.js';

const call = (command: string, args: Record<string, unknown>) => handleHighlightImportCommand({ command, args }, args, null);

function addTopic(nodeId: string, input: { content?: string; parentNodeId?: string; title?: string } = {}) {
  const at = '2026-10-01T00:00:00.000Z';
  upsertNodeSnapshot(openDatabaseConnection().driver, { anchorLink: null, content: input.content ?? BODY, createdAt: at, hostName: 'desktop',
    isTitleManual: true, kind: 'topic', nodeId, parentNodeId: input.parentNodeId ?? null, position: null, reveal: null,
    title: input.title ?? 'The Long Winter', updatedAt: at });
}

async function choosing(text: string) {
  const file = path.join(root, 'My Clippings.txt');
  await fs.writeFile(file, text);
  choose.mockResolvedValue({ canceled: false, filePaths: [file] });
}

async function pickReady(nodeId = 'topic') {
  const picked = await call(NATIVE_COMMANDS.pickHighlightImportSource, { node_id: nodeId }) as NativeHighlightImportPick;
  if (picked.status !== 'ready') throw new Error(picked.status);
  return picked.source;
}

const previewOf = async (sourceId: string) => await call(NATIVE_COMMANDS.previewHighlightImport,
  { book_index: 0, node_id: 'topic', source_id: sourceId }) as NativeHighlightImportPreviewResult;
const runWith = async (sourceId: string, bodyHash: string, includeUnplaced = true) => await call(NATIVE_COMMANDS.runHighlightImport,
  { book_index: 0, expected_body_hash: bodyHash, include_unplaced: includeUnplaced, node_id: 'topic', source_id: sourceId }) as NativeHighlightImportRunResult;
const childCount = () => openDatabaseConnection().driver.queryOne<{ count: number }>(
  "SELECT count(*) AS count FROM nodes WHERE parent_id = 'topic'")!.count;

const FILE = clipping('Highlight', '10-11', 'The river froze early that year.')
  + clipping('Highlight', '20-21', 'A sentence from another edition.')
  + clipping('Highlight', '5-6', 'Other', 'Rivers (Lee)')
  + clipping('Highlight', '7-8', '<You have reached the clipping limit for this item>', 'Rivers (Lee)');

beforeEach(async () => {
  vi.clearAllMocks();
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-highlight-import-'));
  initializeDatabase();
  addTopic('topic');
});
afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(root, { recursive: true, force: true });
});

it('goes from the chosen file to stored highlights, writing nothing before the import is confirmed', async () => {
  await choosing(FILE);
  const source = await pickReady();
  expect(source).toMatchObject({ file_name: 'My Clippings.txt', suggested_book_index: 0, books: [
    { author: 'Jane Doe', highlight_count: 2, limit_reached_count: 0, title: 'The Long Winter' },
    { author: 'Lee', highlight_count: 1, limit_reached_count: 1, title: 'Rivers' }
  ] });
  const preview = await previewOf(source.source_id);
  if (preview.status !== 'ready') throw new Error(preview.status);
  expect(preview.preview).toMatchObject({ already_imported_count: 0, placed_count: 1, unplaced_count: 1 });
  expect(childCount()).toBe(0);

  expect(await runWith(source.source_id, preview.preview.body_hash)).toEqual(
    { added_count: 2, note_count: 0, status: 'imported', too_long_count: 0, unplaced_count: 1 });
  expect(changed).toHaveBeenCalledOnce();
  expect(changed.mock.calls[0]![1].workspaceScope.nodeIds).toHaveLength(3);
  closeDatabaseConnection();
  expect(childCount()).toBe(2);
  expect(await previewOf(source.source_id)).toEqual({ status: 'source_released' });

  const again = await pickReady();
  expect(await previewOf(again.source_id)).toMatchObject({ preview: { already_imported_count: 2, placed_count: 0, unplaced_count: 0 } });
});

it('leaves out the highlights that were not found when asked to', async () => {
  await choosing(FILE);
  const source = await pickReady();
  const preview = await previewOf(source.source_id);
  if (preview.status !== 'ready') throw new Error(preview.status);
  expect(await runWith(source.source_id, preview.preview.body_hash, false)).toMatchObject({ added_count: 1, unplaced_count: 0 });
});

it('writes nothing when the text changed after the preview, and can be confirmed again', async () => {
  await choosing(FILE);
  const source = await pickReady();
  const before = await previewOf(source.source_id);
  if (before.status !== 'ready') throw new Error(before.status);
  addTopic('topic', { content: `${BODY}\n\nOne more line.` });
  expect(await runWith(source.source_id, before.preview.body_hash)).toEqual({ status: 'target_changed' });
  expect(childCount()).toBe(0);
  expect(changed).not.toHaveBeenCalled();
  const after = await previewOf(source.source_id);
  if (after.status !== 'ready') throw new Error(after.status);
  expect(await runWith(source.source_id, after.preview.body_hash)).toMatchObject({ added_count: 2 });
});

it('returns quietly from a cancelled choice and refuses another kind of file', async () => {
  choose.mockResolvedValue({ canceled: true, filePaths: [] });
  expect(await call(NATIVE_COMMANDS.pickHighlightImportSource, { node_id: 'topic' })).toEqual({ status: 'cancelled' });
  await choosing('Chapter 1\n\nIt was a dark night.\n');
  expect(await call(NATIVE_COMMANDS.pickHighlightImportSource, { node_id: 'topic' })).toEqual({ status: 'not_clippings' });
});

it('is offered on books, also those made of chapters, but not on chapters or PDFs', async () => {
  const available = async (nodeId: string) => (await call(NATIVE_COMMANDS.loadHighlightImportActionState, { node_id: nodeId }));
  expect(await available('topic')).toEqual({ available: true });
  addTopic('book');
  addTopic('chapter', { parentNodeId: 'book' });
  expect(await available('book')).toEqual({ available: true });
  addTopic('paper');
  openDatabaseConnection().driver.execute(
    `INSERT INTO import_sources (source_fingerprint, provider, source_kind, source_name, source_locator, first_imported_at,
       last_imported_at, last_content_fingerprint, latest_node_id)
     VALUES ('pdf-1', 'file', 'pdf', 'Paper.pdf', '/tmp/Paper.pdf', '2026-10-01', '2026-10-01', 'content-1', 'paper')`);
  for (const nodeId of ['chapter', 'paper', 'missing']) expect(await available(nodeId)).toEqual({ available: false });
  expect(await call(NATIVE_COMMANDS.pickHighlightImportSource, { node_id: 'paper' })).toEqual({ status: 'target_unsupported' });
  expect(choose).not.toHaveBeenCalled();
});
