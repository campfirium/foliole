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

import {
  applyNodePdfCompression,
  loadNodePdfCompressionSource,
  revealPdfCompressionOriginal,
  revertNodePdfCompression
} from './attachmentPdfCompress.js';
import { restoreNodePdfOriginal } from './attachmentPdfRestore.js';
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
  expect(result).toEqual({
    compressed_size_bytes: COMPRESSED.length, original_copy_saved: true, original_path: originalPath, original_size_bytes: ORIGINAL.length,
    previous_storage_key: ORIGINAL_KEY, status: 'applied', storage_key: COMPRESSED_KEY
  });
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

it('undo puts the original back and removes its Downloads copy', async () => {
  const applied = await applyNodePdfCompression({
    bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en'
  });
  if (applied.status !== 'applied') throw new Error('not applied');

  await expect(revertNodePdfCompression({
    compressedStorageKey: COMPRESSED_KEY, nodeId: 'book', originalPath: applied.original_path, originalStorageKey: ORIGINAL_KEY
  })).resolves.toEqual({ status: 'reverted' });
  expect(loadNodeResourceReferences('book')[0]?.storage_key).toBe(ORIGINAL_KEY);
  await expect(fs.access(applied.original_path)).rejects.toThrow();
});

it('removes the old PDF from Assets immediately when no other topic uses it, and restores it from Downloads on undo', async () => {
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

  await expect(revertNodePdfCompression({
    compressedStorageKey: COMPRESSED_KEY, nodeId: 'book', originalPath: applied.original_path, originalStorageKey: ORIGINAL_KEY
  })).resolves.toEqual({ status: 'reverted' });
  await expect(fs.readFile(oldPath)).resolves.toEqual(ORIGINAL);
  await expect(fs.access(newPath)).rejects.toThrow();
  await expect(fs.access(applied.original_path)).rejects.toThrow();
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

it('restores the earliest original PDF persistently from Downloads or a moved path without deleting Downloads copy', async () => {
  openDatabaseConnection().sqlite.prepare('DELETE FROM nodes WHERE id = ?').run('shared');
  const SMALLER_AGAIN = Buffer.from('%PDF-1.7\ntiny\n');
  const first = await applyNodePdfCompression({
    bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en'
  });
  if (first.status !== 'applied') throw new Error('first apply failed');
  const second = await applyNodePdfCompression({
    bytes: SMALLER_AGAIN, expectedStorageKey: COMPRESSED_KEY, nodeId: 'book', originalFolder: 'en'
  });
  if (second.status !== 'applied') throw new Error('second apply failed');

  await expect(loadNodePdfCompressionSource('book')).resolves.toMatchObject({ has_original_backup: true });

  // Move original away from Downloads so restore asks via open dialog.
  const movedPath = path.join(tempRoot, 'MovedAlice.pdf');
  await fs.rename(first.original_path, movedPath);

  // Wrong file is rejected with hash_mismatch.
  const wrongPath = path.join(tempRoot, 'Other.pdf');
  await fs.writeFile(wrongPath, Buffer.from('%PDF-1.7\nwrong file\n'));
  showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [wrongPath] });
  await expect(restoreNodePdfOriginal('book')).resolves.toEqual({ status: 'hash_mismatch' });

  // Selecting the real moved original restores the earliest original and leaves user's file intact.
  showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [movedPath] });
  await expect(restoreNodePdfOriginal('book')).resolves.toEqual({ status: 'restored' });
  expect(loadNodeResourceReferences('book')[0]?.storage_key).toBe(ORIGINAL_KEY);
  await expect(fs.readFile(movedPath)).resolves.toEqual(ORIGINAL);
  await expect(loadNodePdfCompressionSource('book')).resolves.toMatchObject({ has_original_backup: false });
});

it('reveals only files in the originals folder', async () => {
  expect(revealPdfCompressionOriginal('/etc/passwd')).toEqual({ status: 'invalid' });
  const inside = path.join(mockedDownloadsDir, 'Foliole Original Files', 'Alice.pdf');
  expect(revealPdfCompressionOriginal(inside)).toEqual({ status: 'revealed' });
  expect(showItemInFolder).toHaveBeenCalledWith(inside);
});

it('recompressing a compressed topic keeps Downloads to the true original and still undoes to the previous file', async () => {
  await applyNodePdfCompression({ bytes: COMPRESSED, expectedStorageKey: ORIGINAL_KEY, nodeId: 'book', originalFolder: 'en' });
  const SMALLER = Buffer.from('%PDF-1.7\ntiny\n');
  const smallerKey = `${hashOf(SMALLER)}.pdf`;
  const again = await applyNodePdfCompression({ bytes: SMALLER, expectedStorageKey: COMPRESSED_KEY, nodeId: 'book', originalFolder: 'en' });

  expect(again).toMatchObject({ original_copy_saved: false, previous_storage_key: COMPRESSED_KEY, status: 'applied', storage_key: smallerKey });
  expect(await fs.readdir(path.join(mockedDownloadsDir, 'Foliole Original Files'))).toEqual(['Alice.pdf']);
  if (again.status !== 'applied') throw new Error('not applied');
  expect(path.dirname(again.original_path)).toBe(path.join(mockedAppDataDir, 'pdf-compress-undo'));

  await expect(revertNodePdfCompression({
    compressedStorageKey: smallerKey, nodeId: 'book', originalPath: again.original_path, originalStorageKey: COMPRESSED_KEY
  })).resolves.toEqual({ status: 'reverted' });
  expect(loadNodeResourceReferences('book')[0]?.storage_key).toBe(COMPRESSED_KEY);
  await expect(fs.stat(again.original_path)).rejects.toThrow();
  await expect(loadNodePdfCompressionSource('book')).resolves.toMatchObject({ has_original_backup: true });
});
