// @vitest-environment node

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-pdf-compress-tests';
let mockedDownloadsDir = '/tmp/foliole-pdf-compress-downloads';
const { showItemInFolder, showOpenDialog } = vi.hoisted(() => ({
  showItemInFolder: vi.fn(),
  showOpenDialog: vi.fn()
}));

vi.mock('electron', () => ({
  app: { getPath: (name: string) => (name === 'downloads' ? mockedDownloadsDir : mockedAppDataDir) },
  dialog: { showOpenDialog },
  shell: { showItemInFolder }
}));
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));
vi.mock('../database/pdfIndexing.js', () => ({
  enqueuePdfAttachmentIndexing: vi.fn(),
  markPdfAttachmentIndexPending: vi.fn()
}));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';
import { initializeDatabase } from '../database/migrate.js';
import { loadNodeResourceReferences, replaceNodePdfResourceReference } from '../database/nodeResources.js';
import { updatePdfIndexStatus } from '../database/pdfIndexState.js';

import { applyNodePdfCompression, loadNodePdfCompressionSource, revealPdfOriginalCopy } from './attachmentPdfCompress.js';
import { replaceNodePdf } from './attachmentPdfReplace.js';
import { resolveAttachmentStoragePath } from './resourceResolver.js';

const ORIGINAL = Buffer.from('%PDF-1.7\noriginal scanned book with large images\n');
const COMPRESSED = Buffer.from('%PDF-1.7\nsmall\n');
const hashOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const ORIGINAL_KEY = `${hashOf(ORIGINAL)}.pdf`;
const COMPRESSED_KEY = `${hashOf(COMPRESSED)}.pdf`;
const HIGHLIGHT = '{"id":"h1","kind":"highlight","locator":{"page":2,"x":0.1,"y":0.2,"rects":[]}}';

let tempRoot = '';

function seedNode(id: string, parentId: string | null, anchorLink: string | null) {
  openDatabaseConnection().sqlite.prepare(`INSERT INTO nodes (id, parent_id, title, is_title_manual, hide_title_heading,
    content, reveal, anchor_link, created_at, updated_at, deleted_at) VALUES (?, ?, ?, 1, 0, '', NULL, ?, ?, ?, NULL)`)
    .run(id, parentId, id, anchorLink, '2026-12-16T00:00:00.000Z', '2026-12-16T00:00:00.000Z');
}

function pageText(attachmentId: string) {
  return openDatabaseConnection().sqlite
    .prepare('SELECT page, text FROM pdf_page_text WHERE attachment_id = ? ORDER BY page').all(attachmentId);
}

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-pdf-compress-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  mockedDownloadsDir = path.join(tempRoot, 'Downloads');
  initializeDatabase();
  persistAttachmentFile(resolveAttachmentStoragePath(hashOf(ORIGINAL), undefined, 'application/pdf'), ORIGINAL);
  seedNode('book', null, null);
  seedNode('highlight', 'book', HIGHLIGHT);
  seedNode('shared', null, null);
  for (const node of ['book', 'shared']) {
    replaceNodePdfResourceReference(node, { original_name: 'Alice.pdf', role: 'reference', storage_key: ORIGINAL_KEY });
  }
  const insert = openDatabaseConnection().sqlite.prepare(
    'INSERT INTO pdf_page_text (attachment_id, page, text, page_width, page_height) VALUES (?, ?, ?, 612, 792)'
  );
  insert.run(ORIGINAL_KEY.slice(0, 64), 1, 'Down the Rabbit-Hole');
  insert.run(ORIGINAL_KEY.slice(0, 64), 2, 'Alice was beginning');
  updatePdfIndexStatus({ attachmentId: ORIGINAL_KEY.slice(0, 64), error: null, indexedAt: '2026-12-16T00:00:00.000Z', status: 'ready' });
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('describes the PDF the panel compresses', async () => {
  await expect(loadNodePdfCompressionSource('book')).resolves.toEqual({
    has_indexed_text: true, has_original_backup: false, highlight_count: 1, name: 'Alice.pdf',
    size_bytes: ORIGINAL.length, status: 'ready', storage_key: ORIGINAL_KEY
  });
});

it('swaps in the compressed file, keeps highlights and page text, and saves the original to Downloads', async () => {
  const result = await applyNodePdfCompression({
    bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'zh'
  });

  const originalPath = path.join(mockedDownloadsDir, 'Foliole 原始文件', 'Alice.pdf');
  expect(result).toEqual({ original_path: originalPath, status: 'applied', storage_key: COMPRESSED_KEY });
  expect(await fs.readFile(originalPath)).toEqual(ORIGINAL);
  expect(loadNodeResourceReferences('book')).toEqual([{ original_name: 'Alice.pdf', role: 'reference', storage_key: COMPRESSED_KEY }]);
  expect(loadNodeResourceReferences('shared')[0]?.storage_key).toBe(ORIGINAL_KEY);
  expect(openDatabaseConnection().sqlite.prepare('SELECT anchor_link FROM nodes WHERE id = ?').get('highlight'))
    .toEqual({ anchor_link: HIGHLIGHT });
  expect(pageText(COMPRESSED_KEY.slice(0, 64))).toEqual(pageText(ORIGINAL_KEY.slice(0, 64)));
  expect(openDatabaseConnection().sqlite.prepare('SELECT status FROM pdf_index_state WHERE attachment_id = ?')
    .get(COMPRESSED_KEY.slice(0, 64))).toEqual({ status: 'ready' });
});

it('numbers a second original saved under the same name', async () => {
  await fs.mkdir(path.join(mockedDownloadsDir, 'Foliole Original Files'), { recursive: true });
  await fs.writeFile(path.join(mockedDownloadsDir, 'Foliole Original Files', 'Alice.pdf'), 'earlier');
  const result = await applyNodePdfCompression({
    bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en'
  });
  expect(result).toMatchObject({ original_path: path.join(mockedDownloadsDir, 'Foliole Original Files', 'Alice (2).pdf') });
});

it('refuses when the topic no longer holds the file the panel compressed', async () => {
  await expect(applyNodePdfCompression({
    bytes: COMPRESSED, expectedStorageKey: COMPRESSED_KEY, nodeId: 'book', originalFolder: 'en'
  })).resolves.toEqual({ status: 'changed' });
  await expect(fs.readdir(mockedDownloadsDir)).rejects.toThrow();
});

it('removes the old PDF from Assets immediately when no other topic uses it', async () => {
  openDatabaseConnection().sqlite.prepare('DELETE FROM nodes WHERE id = ?').run('shared');
  const oldPath = resolveAttachmentStoragePath(hashOf(ORIGINAL), undefined, 'application/pdf');
  const newPath = resolveAttachmentStoragePath(hashOf(COMPRESSED), undefined, 'application/pdf');

  const applied = await applyNodePdfCompression({
    bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en'
  });
  if (applied.status !== 'applied') throw new Error('not applied');

  await expect(fs.access(oldPath)).rejects.toThrow();
  await expect(fs.readFile(newPath)).resolves.toEqual(COMPRESSED);
  expect(openDatabaseConnection().sqlite.prepare('SELECT available FROM framed_sync_resource_availability WHERE hash = ?')
    .get(hashOf(ORIGINAL))).toEqual({ available: 0 });
});

it('keeps the old PDF in Assets when another topic (including Trash) still references it', async () => {
  openDatabaseConnection().sqlite.prepare('UPDATE nodes SET deleted_at = ? WHERE id = ?').run('2026-12-16T01:00:00.000Z', 'shared');
  const oldPath = resolveAttachmentStoragePath(hashOf(ORIGINAL), undefined, 'application/pdf');

  const applied = await applyNodePdfCompression({
    bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en'
  });
  expect(applied.status).toBe('applied');
  await expect(fs.readFile(oldPath)).resolves.toEqual(ORIGINAL);
});

it('replaces the PDF only with a file the user picks, opening the picker where the original was saved', async () => {
  openDatabaseConnection().sqlite.prepare('DELETE FROM nodes WHERE id = ?').run('shared');
  const first = await applyNodePdfCompression({
    bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en'
  });
  if (first.status !== 'applied' || !first.original_path) throw new Error('first apply failed');
  const originalsDir = path.join(mockedDownloadsDir, 'Foliole Original Files');

  showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
  await expect(replaceNodePdf('book', 'en')).resolves.toEqual({ status: 'cancelled' });
  expect(showOpenDialog.mock.lastCall?.[0]).toMatchObject({ defaultPath: originalsDir });
  expect(loadNodeResourceReferences('book')[0]?.storage_key).toBe(COMPRESSED_KEY);

  const notPdf = path.join(tempRoot, 'notes.txt');
  await fs.writeFile(notPdf, 'plain text');
  showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [notPdf] });
  await expect(replaceNodePdf('book', 'en')).resolves.toEqual({ status: 'invalid' });

  // The user moved the original elsewhere; whatever file they pick is used, and it stays where it is.
  const movedPath = path.join(tempRoot, 'Moved', 'Alice.pdf');
  await fs.mkdir(path.dirname(movedPath));
  await fs.rename(first.original_path, movedPath);
  showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [movedPath] });
  await expect(replaceNodePdf('book', 'en')).resolves.toEqual({ status: 'replaced' });
  expect(loadNodeResourceReferences('book')[0]?.storage_key).toBe(ORIGINAL_KEY);
  await expect(fs.readFile(movedPath)).resolves.toEqual(ORIGINAL);
  await expect(loadNodePdfCompressionSource('book')).resolves.toMatchObject({ has_original_backup: false });
  await expect(fs.access(resolveAttachmentStoragePath(hashOf(COMPRESSED), undefined, 'application/pdf'))).rejects.toThrow();
});

it('dropping images from a compressed topic saves nothing new and points at the true original', async () => {
  openDatabaseConnection().sqlite.prepare('DELETE FROM nodes WHERE id = ?').run('shared');
  const first = await applyNodePdfCompression({ bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en' });
  const SMALLER = Buffer.from('%PDF-1.7\ntiny\n');
  const smallerKey = `${hashOf(SMALLER)}.pdf`;
  const again = await applyNodePdfCompression({ bytes: SMALLER, expectedStorageKey: COMPRESSED_KEY, nodeId: 'book', originalFolder: 'en' });

  if (first.status !== 'applied') throw new Error('first apply failed');
  expect(again).toEqual({ original_path: first.original_path, status: 'applied', storage_key: smallerKey });
  const originalsDir = path.join(mockedDownloadsDir, 'Foliole Original Files');
  expect(await fs.readdir(originalsDir)).toEqual(['Alice.pdf']);
  await expect(fs.access(path.join(mockedAppDataDir, 'pdf-compress-undo'))).rejects.toThrow();

  showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [path.join(originalsDir, 'Alice.pdf')] });
  await expect(replaceNodePdf('book', 'en')).resolves.toEqual({ status: 'replaced' });
  expect(loadNodeResourceReferences('book')[0]?.storage_key).toBe(ORIGINAL_KEY);
});

it('saves the current file to Downloads before replacing a PDF that was never compressed', async () => {
  openDatabaseConnection().sqlite.prepare('DELETE FROM nodes WHERE id = ?').run('shared');
  const other = path.join(tempRoot, 'Other.pdf');
  await fs.writeFile(other, COMPRESSED);
  showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [other] });
  await expect(replaceNodePdf('book', 'en')).resolves.toEqual({ status: 'replaced' });
  expect(showOpenDialog.mock.lastCall?.[0]).toMatchObject({ defaultPath: mockedDownloadsDir });
  await expect(fs.readFile(path.join(mockedDownloadsDir, 'Foliole Original Files', 'Alice.pdf'))).resolves.toEqual(ORIGINAL);
  expect(loadNodeResourceReferences('book')[0]).toMatchObject({ original_name: 'Other.pdf', storage_key: COMPRESSED_KEY });
});

it('reveals only originals saved in the Downloads originals folder', async () => {
  const applied = await applyNodePdfCompression({ bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en' });
  if (applied.status !== 'applied' || !applied.original_path) throw new Error('apply failed');
  expect(revealPdfOriginalCopy(applied.original_path)).toEqual({ status: 'revealed' });
  expect(showItemInFolder).toHaveBeenLastCalledWith(applied.original_path);
  expect(revealPdfOriginalCopy(path.join(tempRoot, 'elsewhere.pdf'))).toEqual({ status: 'invalid' });
  expect(showItemInFolder).toHaveBeenCalledTimes(1);
});

it('replaces a PDF and saves the original copy without reading either file whole', async () => {
  openDatabaseConnection().sqlite.prepare('DELETE FROM nodes WHERE id = ?').run('shared');
  const large = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(9 * 1024 * 1024, 0x62)]);
  const picked = path.join(tempRoot, 'Large.pdf');
  await fs.writeFile(picked, large);
  showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [picked] });
  const readFile = vi.spyOn(fs, 'readFile');

  await expect(replaceNodePdf('book', 'en')).resolves.toEqual({ status: 'replaced' });

  expect(loadNodeResourceReferences('book')[0]?.storage_key).toBe(`${hashOf(large)}.pdf`);
  await expect(fs.readFile(resolveAttachmentStoragePath(hashOf(large), undefined, 'application/pdf'))).resolves.toEqual(large);
  const wholeReads = readFile.mock.calls.map(call => String(call[0]));
  expect(wholeReads).not.toContain(picked);
  expect(wholeReads.filter(file => file.endsWith('.pdf') && !file.includes(hashOf(large)))).toEqual([]);
  const saved = path.join(mockedDownloadsDir, 'Foliole Original Files', 'Alice.pdf');
  await expect(fs.readFile(saved)).resolves.toEqual(ORIGINAL);
});
