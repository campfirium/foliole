// @vitest-environment node

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-batch-pdf-tests';

vi.mock('electron', () => ({ app: { getPath: () => mockedAppDataDir } }));
vi.mock('../database/pdfIndexing.js', () => ({
  enqueuePdfAttachmentIndexing: vi.fn(),
  markPdfAttachmentIndexPending: vi.fn()
}));
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';
import { initializeDatabase } from '../database/migrate.js';
import { persistNodeResourceReference } from '../database/nodeResources.js';

import { applyAttachmentPdfCompression } from './attachmentBatchPdfCompress.js';
import { readPdfCompressOriginalRecords } from './pdfCompressOriginalStore.js';
import { resolveAttachmentStoragePath } from './resourceResolver.js';

const hashOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const MANUAL = Buffer.from('%PDF-1.7\nmanual with large scanned pages, before compression\n');
const SMALLER = Buffer.from('%PDF-1.7\nmanual, compressed\n');
const keyOf = (bytes: Buffer, ext: string) => `${hashOf(bytes)}.${ext}`;

let tempRoot = '';

function seedNode(id: string, parentId: string | null, title: string, deletedAt: string | null = null) {
  openDatabaseConnection().sqlite.prepare(`INSERT INTO nodes (id, parent_id, title, is_title_manual, hide_title_heading,
    content, created_at, updated_at, deleted_at) VALUES (?, ?, ?, 1, 0, '', ?, ?, ?)`)
    .run(id, parentId, title, '2026-12-16T00:00:00.000Z', '2026-12-16T00:00:00.000Z', deletedAt);
}

function store(bytes: Buffer, mime: string) {
  persistAttachmentFile(resolveAttachmentStoragePath(hashOf(bytes), undefined, mime), bytes);
}

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-batch-pdf-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  store(MANUAL, 'application/pdf');
  seedNode('manual-a', null, 'Bread maker');
  seedNode('manual-b', null, 'Appliances');
  seedNode('manual-old', null, 'Old manual', '2026-12-01T00:00:00.000Z');
  for (const node of ['manual-a', 'manual-b', 'manual-old']) {
    persistNodeResourceReference(node, { storage_key: keyOf(MANUAL, 'pdf'), role: 'reference', original_name: 'SD-P1000.pdf' });
  }
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function pdfKeys() {
  return Object.fromEntries(openDatabaseConnection().sqlite.prepare("SELECT id, resource_references FROM nodes WHERE resource_references <> '[]' ORDER BY id").all()
    .map((row) => {
      const node = row as { id: string; resource_references: string };
      return [node.id, (JSON.parse(node.resource_references) as { storage_key: string }[])[0]?.storage_key];
    }));
}

const assetPath = (bytes: Buffer) => resolveAttachmentStoragePath(hashOf(bytes), undefined, 'application/pdf');

it('moves every topic using the file, Trash included, saves the original once, and frees the old file', async () => {
  const result = await applyAttachmentPdfCompression({ bytes: SMALLER, originalFolder: 'en', storageKey: keyOf(MANUAL, 'pdf') });

  expect(result).toMatchObject({ status: 'applied', storage_key: keyOf(SMALLER, 'pdf') });
  expect(pdfKeys()).toEqual({ 'manual-a': keyOf(SMALLER, 'pdf'), 'manual-b': keyOf(SMALLER, 'pdf'), 'manual-old': keyOf(SMALLER, 'pdf') });
  const originalPath = (result as { original_path: string }).original_path;
  expect(path.basename(originalPath)).toBe('SD-P1000.pdf');
  expect(await fs.readFile(originalPath)).toEqual(MANUAL);
  await expect(fs.stat(assetPath(MANUAL))).rejects.toThrow();
  expect(await fs.readFile(assetPath(SMALLER))).toEqual(SMALLER);
  const records = readPdfCompressOriginalRecords(openDatabaseConnection().dbPath);
  expect(Object.keys(records).sort()).toEqual(['manual-a', 'manual-b', 'manual-old']);
  expect(records['manual-b']).toMatchObject({ originalPath, originalStorageKey: keyOf(MANUAL, 'pdf') });
});

it('leaves the file alone while a topic using it is open for editing, or when the result is not smaller', async () => {
  await runWithDatabaseConnectionOwner(() => openDatabaseConnection().driver.execute(
    'INSERT INTO node_version_local_holds VALUES (?, ?, ?, ?)', ['editor', 'manual-b', 'v1', 'now']));
  expect(await applyAttachmentPdfCompression({ bytes: SMALLER, originalFolder: 'en', storageKey: keyOf(MANUAL, 'pdf') }))
    .toEqual({ status: 'editing' });
  await runWithDatabaseConnectionOwner(() => openDatabaseConnection().driver.execute('DELETE FROM node_version_local_holds'));
  const larger = Buffer.concat([MANUAL, Buffer.from('padding')]);
  expect(await applyAttachmentPdfCompression({ bytes: larger, originalFolder: 'en', storageKey: keyOf(MANUAL, 'pdf') }))
    .toEqual({ status: 'invalid' });

  expect(new Set(Object.values(pdfKeys()))).toEqual(new Set([keyOf(MANUAL, 'pdf')]));
  expect(await fs.readFile(assetPath(MANUAL))).toEqual(MANUAL);
  await expect(fs.readdir(path.join(mockedAppDataDir, 'Foliole Original Files'))).rejects.toThrow();
});
