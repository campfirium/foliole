// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { bodyPartNodeId } from '../../lib/core/database/bodyPartitionIdentity.js';
import { initializeDatabaseSchema } from '../../lib/core/database/migrations.js';
import { bindParentOrderWriter } from '../../lib/core/database/parentOrderWriter.js';
import { writeV082Backup } from '../../src/shared/platform/companion/backupRestore/companionV082Backup.testSupport.js';
import { clearAttachmentLibraryPathSnapshot, publishAttachmentLibraryPathSnapshot } from '../attachments/attachmentLibraryPathSnapshot.js';
import { createBetterSqlite3Driver } from '../database/betterSqlite3Driver.js';
import { upsertNodeSnapshot } from '../database/nodeMutations.js';
import { flushNodeSyncVersionWithDriver } from '../database/nodeSyncVersionFromDriver.js';
import { migrateStoredDataImages } from '../database/storedDataImageMigration.js';
import { storedDataImageMigrationTarget } from '../database/storedDataImageMigrationVersion.js';

import { mergeDesktopLibrary } from './desktopLibraryMerge.js';

type Connection = { driver: ReturnType<typeof createBetterSqlite3Driver>; sqlite: Database.Database; dbPath: string };
const connection = vi.hoisted(() => ({ current: null as Connection | null }));
vi.mock('../database/connection.js', () => ({
  openDatabaseConnection: () => connection.current,
  runWithDatabaseConnectionOwner: (fn: () => unknown) => fn()
}));
vi.mock('node:worker_threads', async (original) => {
  const native = await original<typeof import('node:worker_threads')>();
  return { ...native, Worker: class extends native.Worker {
    constructor(url: URL, options: import('node:worker_threads').WorkerOptions) {
      super(new URL(url.href.replace(/\.js$/u, '.ts')), { ...options,
        execArgv: ['--experimental-loader', './scripts/android/ts-js-extension-loader.mjs', '--experimental-transform-types'] });
    }
  } };
});

const WRITTEN = '2026-08-01T00:00:00.000Z';
const now = '2026-11-22T00:00:00.000Z';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=';
const KEY = `${createHash('sha256').update(Buffer.from(PNG, 'base64')).digest('hex')}.png`;
const BODY = `start\n\n![One](data:image/png;base64,${PNG})\n\ntail`;
const CONVERTED = `start\n\n![One](asset://${KEY})\n\ntail`;
let temp = '';
const opened: Database.Database[] = [];

beforeEach(async () => {
  temp = await mkdtemp(path.join(tmpdir(), 'foliole-merge-images-'));
  await mkdir(path.join(temp, 'library'));
  publishAttachmentLibraryPathSnapshot({ assetsDir: path.join(temp, 'assets'), libraryScope: temp });
});

afterEach(async () => {
  for (const sqlite of opened.splice(0)) if (sqlite.open) sqlite.close();
  clearAttachmentLibraryPathSnapshot();
  await rm(temp, { recursive: true, force: true });
});

function openLibrary(name: string): Connection {
  const dbPath = path.join(temp, 'library', name);
  const sqlite = new Database(dbPath);
  opened.push(sqlite);
  initializeDatabaseSchema(sqlite);
  sqlite.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
    .run('host_name', JSON.stringify('desktop'), now);
  const driver = createBetterSqlite3Driver(sqlite);
  bindParentOrderWriter(driver, { deviceAnchor: name, libraryPath: dbPath });
  return connection.current = { driver, sqlite, dbPath };
}

function addTopic(library: Connection, id: string, content: string) {
  connection.current = library;
  upsertNodeSnapshot({ nodeId: id, parentNodeId: null, kind: 'topic', title: id, isTitleManual: true,
    content, reveal: null, anchorLink: null, position: null, createdAt: WRITTEN, updatedAt: WRITTEN });
  flushNodeSyncVersionWithDriver(library.driver, id, 'desktop', WRITTEN);
}

/** A desktop library written before inline images were moved, and the same library after its upgrade. */
async function upgradedPair() {
  const target = openLibrary('target.db');
  addTopic(target, 'shared', BODY);
  addTopic(target, 'edited', BODY);
  const sourcePath = path.join(temp, 'old.db');
  await target.sqlite.backup(sourcePath);
  const source = new Database(sourcePath);
  addSourceOnly(source, sourcePath);
  source.pragma(`user_version = ${storedDataImageMigrationTarget() - 1}`);
  source.close();
  target.driver.transaction(() => migrateStoredDataImages(target,
    { assetsDir: path.join(temp, 'assets'), hostName: 'desktop' }));
  addTopic(target, 'edited', `${CONVERTED}\n\nwritten later`);
  return { target, sourcePath };
}

function addSourceOnly(sqlite: Database.Database, dbPath: string) {
  const current = connection.current;
  const driver = createBetterSqlite3Driver(sqlite);
  bindParentOrderWriter(driver, { deviceAnchor: 'old', libraryPath: dbPath });
  addTopic({ driver, sqlite, dbPath }, 'source-only', BODY);
  connection.current = current;
}

const run = (sourcePath: string) =>
  mergeDesktopLibrary({ sourcePath, attachmentsDirectory: null, folderTitle: 'Merged', now });
const content = (library: Connection, id: string) =>
  (library.sqlite.prepare('SELECT content FROM nodes WHERE id = ?').get(id) as { content: string }).content;
const alternatives = (library: Connection) =>
  library.sqlite.prepare("SELECT node_id FROM node_text_alternatives WHERE status = 'available'").all();

it.each([['database', false], ['compressed backup', true]])(
  'converts an older desktop %s before merging, without repeating upgraded materials', async (_label, compress) => {
    const { target, sourcePath } = await upgradedPair();
    const chosen = compress ? `${sourcePath}.gz` : sourcePath;
    if (compress) await writeFile(chosen, gzipSync(await readFile(sourcePath)));
    const before = await readFile(chosen);

    const result = await run(chosen);

    expect(result).toMatchObject({ added: 1, alternatives: 0, attachmentsMissing: 0 });
    expect(content(target, 'source-only')).toBe(CONVERTED);
    expect(content(target, 'shared')).toBe(CONVERTED);
    expect(content(target, 'edited')).toBe(`${CONVERTED}\n\nwritten later`);
    expect(alternatives(target)).toEqual([]);
    expect(await readFile(path.join(temp, 'assets', KEY))).toEqual(Buffer.from(PNG, 'base64'));
    expect(await readFile(chosen)).toEqual(before);
    expect(await run(chosen)).toMatchObject({ added: 0, alternatives: 0, attachmentsMissing: 0 });
  });

it('converts the inline images of a phone backup before merging it', async () => {
  const folder = path.join(temp, 'Phone Backup');
  await mkdir(folder);
  const sqlite = writeV082Backup(path.join(folder, 'Foliole.sqlite'));
  sqlite.prepare('UPDATE nodes SET content = ? WHERE id = ?').run(BODY, 'topic-1');
  const part = bodyPartNodeId('topic-2', 1);
  const insert = sqlite.prepare(`INSERT INTO nodes (id, parent_id, kind, title, content, created_at, updated_at)
    VALUES (?, ?, 'topic', 'Long', ?, ?, ?)`);
  insert.run('topic-2', null, '', WRITTEN, WRITTEN);
  insert.run(part, 'topic-2', BODY, WRITTEN, WRITTEN);
  sqlite.close();
  const before = await readFile(path.join(folder, 'Foliole.sqlite'));
  const target = openLibrary('target.db');

  const result = await run(folder);

  expect(result).toMatchObject({ attachmentsMissing: 0 });
  expect(content(target, 'topic-1')).toBe(CONVERTED);
  expect(content(target, 'topic-2')).toBe(CONVERTED);
  expect(target.sqlite.prepare('SELECT id FROM nodes WHERE id = ?').get(part)).toBeUndefined();
  expect(await readFile(path.join(temp, 'assets', KEY))).toEqual(Buffer.from(PNG, 'base64'));
  expect(await readFile(path.join(folder, 'Foliole.sqlite'))).toEqual(before);
});
