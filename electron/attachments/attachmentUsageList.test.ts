// @vitest-environment node

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-attachment-list-tests';

vi.mock('electron', () => ({ app: { getPath: () => mockedAppDataDir }, shell: { openPath: async () => '' } }));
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

import { openAttachmentFile } from './attachmentOpenFile.js';
import { listUsedAttachments } from './attachmentUsageList.js';
import { resolveAttachmentStoragePath } from './resourceResolver.js';

const hashOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const BOOK = Buffer.from('%PDF-1.7\nbook\n');
const MANUAL = Buffer.from('%PDF-1.7\nmanual, larger than the book file\n');
const PHOTO = Buffer.from('jpeg bytes');
const TRASHED = Buffer.from('%PDF-1.7\nonly in trash\n');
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
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-attachment-list-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  store(BOOK, 'application/pdf');
  store(MANUAL, 'application/pdf');
  store(PHOTO, 'image/jpeg');
  store(TRASHED, 'application/pdf');
  seedNode('books', null, 'Books');
  seedNode('psych', 'books', 'Psychology');
  seedNode('book', 'psych', 'Cognition');
  seedNode('kitchen', null, 'Kitchen');
  seedNode('manual-a', 'kitchen', 'Bread maker');
  seedNode('manual-b', null, 'Appliances');
  seedNode('manual-old', null, 'Old manual', '2026-12-01T00:00:00.000Z');
  seedNode('trashed', null, 'Deleted book', '2026-12-01T00:00:00.000Z');
  seedNode('travel', null, 'Travel');
  persistNodeResourceReference('book', { storage_key: keyOf(BOOK, 'pdf'), role: 'reference', original_name: 'Cognition.pdf' });
  for (const node of ['manual-a', 'manual-b', 'manual-old']) {
    persistNodeResourceReference(node, { storage_key: keyOf(MANUAL, 'pdf'), role: 'reference', original_name: 'SD-P1000.pdf' });
  }
  persistNodeResourceReference('trashed', { storage_key: keyOf(TRASHED, 'pdf'), role: 'reference', original_name: 'Gone.pdf' });
  persistNodeResourceReference('travel', { storage_key: keyOf(PHOTO, 'jpg'), role: 'image', original_name: 'IMG_2041.jpg' });
  persistNodeResourceReference('travel', { storage_key: `${'f'.repeat(64)}.png`, role: 'image', original_name: 'missing.png' });
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

/** Runs a call while another task holds the database, and keeps a second one queued behind the call's own turn. */
async function whileDatabaseIsBusy<T>(call: () => Promise<T>) {
  const holds: (() => void)[] = [];
  const hold = () => runWithDatabaseConnectionOwner(() => new Promise<void>(resolve => { holds.push(resolve); }));
  const first = hold();
  const settled = Promise.resolve().then(call).then(value => ({ value }), (error: unknown) => ({ error }));
  await setImmediate();
  const second = hold();
  holds[0]?.();
  await first;
  await setImmediate();
  holds[1]?.();
  await second;
  return settled;
}

it('waits its turn to list used files instead of failing while the database is busy', async () => {
  await expect(whileDatabaseIsBusy(() => listUsedAttachments()))
    .resolves.toMatchObject({ value: [{ name: 'SD-P1000.pdf' }, {}, {}] });
});

it('waits its turn to open a file instead of failing while the database is busy', async () => {
  await expect(whileDatabaseIsBusy(() => openAttachmentFile(keyOf(BOOK, 'pdf'), false)))
    .resolves.toEqual({ value: { status: 'opened' } });
});

it('lists each file live topics use once, largest first, with every live topic path', async () => {
  const files = await listUsedAttachments();

  expect(files.map((file) => [file.name, file.kind, file.size_bytes])).toEqual([
    ['SD-P1000.pdf', 'pdf', MANUAL.byteLength],
    ['Cognition.pdf', 'pdf', BOOK.byteLength],
    ['IMG_2041.jpg', 'image', PHOTO.byteLength]
  ]);
  expect(files[0]!.topics).toEqual([
    { node_id: 'manual-b', path: ['Appliances'] },
    { node_id: 'manual-a', path: ['Kitchen', 'Bread maker'] }
  ]);
  expect(files[1]!.topics).toEqual([{ node_id: 'book', path: ['Books', 'Psychology', 'Cognition'] }]);
});

it('leaves out files only Trash topics use and files missing on this device', async () => {
  const names = (await listUsedAttachments()).map((file) => file.name);

  expect(names).not.toContain('Gone.pdf');
  expect(names).not.toContain('missing.png');
});
