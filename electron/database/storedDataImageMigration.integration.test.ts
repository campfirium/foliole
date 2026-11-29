// @vitest-environment node
import { createHash } from 'node:crypto';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appRoot = '';
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(appRoot, 'app'), app_cache_dir: path.join(appRoot, 'cache'),
  app_config_dir: path.join(appRoot, 'config'), app_log_dir: path.join(appRoot, 'logs'),
  documents_dir: path.join(appRoot, 'Documents')
}) }));

import { bodyPartPrefix } from '../../lib/core/database/bodyPartitionIdentity.js';
import { softDeleteNodes, upsertNodeSnapshot } from '../../lib/core/database/nodeMutations.js';
import { resolveDesktopHostName } from '../sync/companionLanPayloads.js';

import { closeDatabaseConnection, resolveDatabasePath } from './connection.js';
import { initializeDatabase } from './migrate.js';
import { loadDesktopReadingResume, saveDesktopReadingResume } from './readingResume.js';
import { resolveRuntimeDataPaths } from './runtimeDataPaths.js';
import { storedDataImageMigrationTarget } from './storedDataImageMigrationVersion.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=';
const IMAGE = `![One](data:image/png;base64,${PNG})`;
const BODY = `start\n\n${IMAGE}\n\nbetween\n\n${IMAGE}\n\ntail`;
const WRITTEN = '2026-08-01T00:00:00.000Z';

beforeEach(async () => { appRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-data-images-')); });
afterEach(async () => { closeDatabaseConnection(); await fs.rm(appRoot, { recursive: true, force: true }); });

type Connection = ReturnType<typeof initializeDatabase>;

function add(connection: Connection, nodeId: string, content: string, parentNodeId: string | null = null,
  anchored?: string) {
  const from = anchored ? BODY.indexOf(anchored) : 0;
  upsertNodeSnapshot(connection.driver, { nodeId, kind: 'topic', title: nodeId, content, parentNodeId,
    isTitleManual: true, reveal: null, position: 0, createdAt: WRITTEN, updatedAt: WRITTEN,
    anchorLink: anchored ? { id: nodeId, kind: 'highlight',
      locator: { from, to: from + anchored.length, originalText: anchored } } : null });
}

const read = (connection: Connection, nodeId: string) => connection.sqlite.prepare(
  `SELECT content, updated_at, deleted_at, anchor_link, resource_references, current_version_id
   FROM nodes WHERE id = ?`).get(nodeId) as { content: string; updated_at: string; deleted_at: string | null;
  anchor_link: string | null; resource_references: string; current_version_id: string | null };

function anchorText(connection: Connection, parentId: string, childId: string) {
  const { locator } = JSON.parse(read(connection, childId).anchor_link!) as
    { locator: { from: number; to: number; originalText: string } };
  expect(read(connection, parentId).content.slice(locator.from, locator.to)).toBe(locator.originalText);
  return locator;
}

function seed() {
  const connection = initializeDatabase();
  add(connection, 'topic', BODY);
  add(connection, 'before', 'start', 'topic', 'start');
  add(connection, 'between', 'between', 'topic', 'between');
  add(connection, 'around', IMAGE, 'topic', `${IMAGE}\n\nbetween`);
  add(connection, 'trashed', BODY);
  add(connection, 'broken', BODY);
  add(connection, 'split', BODY);
  add(connection, `${bodyPartPrefix('split')}000000000001`, BODY, 'split');
  softDeleteNodes(connection.driver, { nodeIds: ['trashed'], deletedAt: '2026-08-02T00:00:00.000Z' });
  connection.sqlite.prepare("UPDATE nodes SET resource_references = '[{}]' WHERE id = 'broken'").run();
  connection.sqlite.prepare(`INSERT INTO node_view_state
    (node_id, host_name, scroll_top, reading_offset, selection_from, selection_to, source, updated_at)
    VALUES ('topic', ?, 0, ?, ?, ?, 'user-scroll', ?)`)
    .run(resolveDesktopHostName(), BODY.indexOf('tail'), BODY.indexOf('between'), BODY.indexOf('between') + 7, WRITTEN);
  saveDesktopReadingResume(connection.driver, { offset: BODY.indexOf('tail'), hostName: 'here', updatedAt: WRITTEN,
    context: { ...loadDesktopReadingResume(connection.driver, 'topic')!, offset: null } });
  connection.sqlite.pragma(`user_version = ${storedDataImageMigrationTarget() - 1}`);
  closeDatabaseConnection();
}

it('moves stored inline images into attachments when an older library is upgraded', () => {
  seed();
  const connection = initializeDatabase();

  const topic = read(connection, 'topic');
  expect(topic.content).not.toContain('data:');
  expect(topic.updated_at).toBe(WRITTEN);
  const [reference] = JSON.parse(topic.resource_references) as Array<{ storage_key: string }>;
  const file = readFileSync(path.join(resolveRuntimeDataPaths().assetsDir, reference!.storage_key));
  expect(createHash('sha256').update(file).digest('hex')).toBe(reference!.storage_key.slice(0, 64));

  expect(anchorText(connection, 'topic', 'before').originalText).toBe('start');
  expect(anchorText(connection, 'topic', 'between').originalText).toBe('between');
  expect(anchorText(connection, 'topic', 'around').originalText).toMatch(/^!\[One\]\(asset:.*between$/s);
  expect(read(connection, 'around').content).toBe(`![One](asset://${reference!.storage_key})`);

  const view = connection.sqlite.prepare("SELECT * FROM node_view_state WHERE node_id = 'topic'").get() as
    { reading_offset: number; selection_from: number; selection_to: number };
  expect(topic.content.slice(view.reading_offset)).toBe('tail');
  expect(topic.content.slice(view.selection_from, view.selection_to)).toBe('between');
  expect(loadDesktopReadingResume(connection.driver, 'topic')!.offset).toBe(topic.content.indexOf('tail'));

  expect(read(connection, 'trashed')).toMatchObject({ deleted_at: '2026-08-02T00:00:00.000Z', content: topic.content });
  expect(read(connection, 'broken').content).toBe(BODY);
  expect(read(connection, 'split').content).toBe(topic.content + topic.content);
  expect(read(connection, `${bodyPartPrefix('split')}000000000001`).content).toBe('');

  const version = connection.sqlite.prepare('SELECT body_text, created_at FROM node_sync_versions WHERE version_id = ?')
    .get(topic.current_version_id);
  expect(version).toEqual({ body_text: topic.content, created_at: WRITTEN });
});

it('leaves a library already at the migration version alone', () => {
  seed();
  const sqlite = new Database(resolveDatabasePath());
  sqlite.pragma(`user_version = ${storedDataImageMigrationTarget()}`);
  sqlite.close();
  expect(read(initializeDatabase(), 'topic').content).toBe(BODY);
});

it('rolls the whole upgrade back on a storage failure', async () => {
  seed();
  // A file where the attachment folder belongs makes every write fail the way a full disk would.
  const { assetsDir } = resolveRuntimeDataPaths();
  await fs.rm(assetsDir, { recursive: true, force: true });
  await fs.writeFile(assetsDir, 'occupied');
  expect(() => initializeDatabase()).toThrow(/EEXIST|ENOTDIR/);
  const sqlite = new Database(resolveDatabasePath(), { readonly: true });
  expect(sqlite.pragma('user_version', { simple: true })).toBe(storedDataImageMigrationTarget() - 1);
  expect(sqlite.prepare("SELECT content FROM nodes WHERE id = 'topic'").get()).toEqual({ content: BODY });
  sqlite.close();
});
