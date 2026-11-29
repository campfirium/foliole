// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appRoot = '';
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(appRoot, 'app'), app_cache_dir: path.join(appRoot, 'cache'),
  app_config_dir: path.join(appRoot, 'config'), app_log_dir: path.join(appRoot, 'logs'),
  documents_dir: path.join(appRoot, 'Documents')
}) }));
let target: number | null = null;
vi.mock('./storedDataImageMigrationVersion.js', () => ({ storedDataImageMigrationTarget: () => target }));

import { bodyPartNodeId } from '../../lib/core/database/bodyPartitionIdentity.js';
import { DATABASE_SCHEMA_VERSION } from '../../lib/core/database/migrations.js';
import { writeNodeBody } from '../../lib/core/database/nodeBodyMutation.js';
import {
  PARTITION_ANCHORS_SQL, PARTITION_SOURCE_SQL, planNodeBodyMigrationPartitions, type PartitionAnchor,
  type PartitionSource
} from '../../lib/core/database/nodeBodyPartitionMigrationPlan.js';
import { softDeleteNodes, upsertNodeSnapshot } from '../../lib/core/database/nodeMutations.js';
import { rewriteParentChildOrder } from '../../lib/core/database/nodeOrderMutations.js';
import { saveNodeReadingStateWithSync } from '../../lib/core/database/nodeReadingSyncState.js';
import { readBodyPartIds, readPartitionedNodeBody } from '../../lib/core/database/partitionedNodeBody.js';
import { partitionStoredNodeBody } from '../../lib/core/database/partitionedNodeBodyMutation.js';
import { convertStoredDataImageContent } from '../../lib/core/import/storedDataImages.js';
import { TEXT_BODY_MAX_BYTES, utf8ByteLength } from '../../lib/core/nodes/textBodyBudget.js';
import { resolveDesktopHostName } from '../sync/companionLanPayloads.js';

import { closeDatabaseConnection } from './connection.js';
import { initializeDatabase } from './migrate.js';
import { loadDesktopReadingResume, saveDesktopReadingResume } from './readingResume.js';

const TINY = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=', 'base64');
const WRITTEN = '2026-08-01T00:00:00.000Z';
const TRASHED = '2026-08-02T00:00:00.000Z';

// A complete PNG padded with a text chunk, so its encoded form has a chosen size.
function image(label: string, bytes: number) {
  const chunk = Buffer.alloc(bytes + 12, label);
  chunk.writeUInt32BE(bytes, 0);
  chunk.write('tEXt', 4);
  const png = Buffer.concat([TINY.subarray(0, -12), chunk, TINY.subarray(-12)]);
  return `![${label}](data:image/png;base64,${png.toString('base64')})`;
}

const words = (label: string, bytes: number) => `${label} `.repeat(Math.ceil(bytes / (label.length + 1))).slice(0, bytes);
// The second image straddles the size limit with no paragraph break near it, so an unprotected split cuts it.
const SECOND = image('b', 700_000);
const BODY = `opening mark\n\n${image('a', 300_000)}\n\nmiddle mark\n\n${SECOND}\n\nclosing mark`;

beforeEach(async () => { target = null; appRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-families-')); });
afterEach(async () => { closeDatabaseConnection(); await fs.rm(appRoot, { recursive: true, force: true }); });

type Connection = ReturnType<typeof initializeDatabase>;
interface Row { content: string; parent_id: string | null; deleted_at: string | null; updated_at: string;
  title: string; anchor_link: string | null }

const read = (connection: Connection, nodeId: string) => connection.sqlite.prepare(
  'SELECT content, parent_id, deleted_at, updated_at, title, anchor_link FROM nodes WHERE id = ?').get(nodeId) as Row;

function add(connection: Connection, nodeId: string, content: string, parentNodeId: string | null = null,
  quote?: { from: number; text: string }) {
  upsertNodeSnapshot(connection.driver, { nodeId, kind: 'topic', title: nodeId, content, parentNodeId,
    isTitleManual: true, reveal: null, position: 0, createdAt: WRITTEN, updatedAt: WRITTEN,
    anchorLink: quote ? { id: nodeId, kind: 'highlight',
      locator: { from: quote.from, to: quote.from + quote.text.length, originalText: quote.text } } : null });
}

/** A material holding `body` with quotes under it, not yet split. */
function addMaterial(connection: Connection, nodeId: string, body: string, quotes: string[]) {
  add(connection, nodeId, '');
  writeNodeBody({ driver: connection.driver, nodeId, title: nodeId, content: body, updatedAt: WRITTEN });
  for (const text of quotes) add(connection, `${nodeId}:${text}`, text, nodeId, { from: body.indexOf(text), text });
}

// The statements the released schema upgrade ran when it split a long body; it did not protect images.
function upgradeSplit(connection: Connection, nodeId: string, text: string) {
  const [node] = connection.sqlite.prepare(PARTITION_SOURCE_SQL).all(nodeId) as PartitionSource[];
  const anchors = connection.sqlite.prepare(PARTITION_ANCHORS_SQL).all(nodeId) as PartitionAnchor[];
  const plan = planNodeBodyMigrationPartitions({ node: node!, text, anchors, existing: [], now: WRITTEN,
    searchInvalidations: false });
  for (const statement of plan.statements) connection.sqlite.prepare(statement.sql).run(...statement.params);
}

function quoted(connection: Connection, childId: string) {
  const child = read(connection, childId);
  const { locator } = JSON.parse(child.anchor_link!) as { locator: { from: number; to: number; originalText: string } };
  expect(read(connection, child.parent_id!).content.slice(locator.from, locator.to)).toBe(locator.originalText);
  return { parentId: child.parent_id, text: locator.originalText, updatedAt: child.updated_at };
}

function upgrade() {
  closeDatabaseConnection();
  target = DATABASE_SCHEMA_VERSION + 1;
  return initializeDatabase();
}

const converted = (body: string) => convertStoredDataImageContent(body)!.content;

function partHolding(connection: Connection, rootId: string, text: string) {
  return readBodyPartIds(connection.driver, rootId).find(id => read(connection, id).content.includes(text))!;
}

function markReading(connection: Connection, nodeId: string, text: string, at: string) {
  const offset = read(connection, nodeId).content.indexOf(text);
  connection.sqlite.prepare(`INSERT INTO node_view_state
    (node_id, host_name, scroll_top, reading_offset, selection_from, selection_to, source, updated_at)
    VALUES (?, ?, 0, ?, NULL, NULL, 'user-scroll', ?)`).run(nodeId, resolveDesktopHostName(), offset, at);
  saveDesktopReadingResume(connection.driver, { offset, hostName: 'here', updatedAt: at,
    context: { ...loadDesktopReadingResume(connection.driver, nodeId)!, offset: null } });
}

it('restores images that the upgrade split cut apart and makes the material whole', () => {
  let connection = initializeDatabase();
  addMaterial(connection, 'book', BODY, ['opening mark', 'middle mark', 'closing mark']);
  upgradeSplit(connection, 'book', BODY);
  const parts = readBodyPartIds(connection.driver, 'book');
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.some(id => read(connection, id).content.includes(SECOND))).toBe(false);
  const last = partHolding(connection, 'book', 'closing mark');
  markReading(connection, last, 'closing mark', '2026-08-05T00:00:00.000Z');
  add(connection, 'note', 'a note', last);
  saveNodeReadingStateWithSync(connection.driver, { nodeId: last, hostName: resolveDesktopHostName(),
    updatedAt: '2026-08-05T00:00:00.000Z', reading: { intervalDurationMs: 1, intervalGrowthFactor: 2,
      lastHandledAt: '2026-08-05T00:00:00.000Z', nextAt: '2026-09-01T00:00:00.000Z', priority: 3,
      readingPosition: 0, repetitionCount: 4, state: 'active' } });

  connection = upgrade();

  const book = read(connection, 'book');
  expect(book.content).toBe(converted(BODY));
  expect(book.updated_at).toBe(WRITTEN);
  for (const part of parts) expect(read(connection, part)).toMatchObject({ content: '', parent_id: 'book' });
  expect(readBodyPartIds(connection.driver, 'book')).toEqual([]);
  for (const text of ['opening mark', 'middle mark', 'closing mark']) {
    expect(quoted(connection, `book:${text}`)).toMatchObject({ parentId: 'book', text });
  }
  expect(read(connection, 'note').parent_id).toBe('book');
  const view = connection.sqlite.prepare("SELECT reading_offset FROM node_view_state WHERE node_id = 'book'").get();
  expect(view).toEqual({ reading_offset: book.content.indexOf('closing mark') });
  expect(loadDesktopReadingResume(connection.driver, 'book')!.offset).toBe(book.content.indexOf('closing mark'));
  expect(connection.sqlite.prepare("SELECT repetition_count FROM node_reading WHERE node_id = 'book'").get())
    .toEqual({ repetition_count: 4 });
});

it('keeps later edits when rejoining parts made by import or overlong editing, live or in Trash', () => {
  let connection = initializeDatabase();
  for (const id of ['edited', 'trashed']) {
    addMaterial(connection, id, BODY, ['middle mark', 'closing mark']);
    partitionStoredNodeBody(connection.driver, id, WRITTEN);
  }
  const [first, ...rest] = readBodyPartIds(connection.driver, 'edited');
  const second = rest[0]!;
  const changed = read(connection, first!).content.replace('opening mark', 'opening mark (edited)');
  writeNodeBody({ driver: connection.driver, nodeId: first!, title: 'renamed', content: changed, updatedAt: WRITTEN });
  add(connection, 'elsewhere', 'elsewhere');
  connection.sqlite.prepare('UPDATE nodes SET parent_id = ?, title = ? WHERE id = ?').run('elsewhere', 'moved', second);
  rewriteParentChildOrder(connection.driver, 'edited',
    [...rest.slice(1), first!, 'edited:middle mark', 'edited:closing mark']);
  addMaterial(connection, 'pruned', `${BODY}\n\n${words('gone', 900_000)}`, []);
  partitionStoredNodeBody(connection.driver, 'pruned', WRITTEN);
  const removed = readBodyPartIds(connection.driver, 'pruned').at(-1)!;
  const removedText = read(connection, removed).content;
  softDeleteNodes(connection.driver, { nodeIds: [removed], deletedAt: TRASHED });
  const kept = readPartitionedNodeBody(connection.driver, 'pruned');
  const subtree = ['trashed', ...readBodyPartIds(connection.driver, 'trashed'), 'trashed:middle mark', 'trashed:closing mark'];
  softDeleteNodes(connection.driver, { nodeIds: subtree, deletedAt: TRASHED });

  connection = upgrade();

  expect(read(connection, 'edited').content).toBe(converted(BODY.replace('opening mark', 'opening mark (edited)')));
  expect(read(connection, second)).toMatchObject({ content: '', parent_id: 'edited' });
  expect(quoted(connection, 'edited:closing mark')).toMatchObject({ parentId: 'edited', text: 'closing mark' });
  expect(read(connection, 'pruned').content).toBe(converted(kept));
  expect(read(connection, removed)).toMatchObject({ content: removedText, deleted_at: TRASHED });
  expect(read(connection, 'trashed')).toMatchObject({ content: converted(BODY), deleted_at: TRASHED });
  expect(quoted(connection, 'trashed:middle mark')).toMatchObject({ parentId: 'trashed', text: 'middle mark' });
});

it('splits a material again when its text alone is too long, reusing the numbered parts', () => {
  let connection = initializeDatabase();
  const body = `${words('alpha', 700_000)}\n\n${image('a', 600_000)}\n\nmiddle mark\n\n${words('beta', 700_000)}`
    + '\n\nclosing mark';
  addMaterial(connection, 'long', body, ['middle mark', 'closing mark']);
  upgradeSplit(connection, 'long', body);
  const before = readBodyPartIds(connection.driver, 'long');
  markReading(connection, partHolding(connection, 'long', 'closing mark'), 'closing mark', TRASHED);

  connection = upgrade();

  const after = readBodyPartIds(connection.driver, 'long');
  expect(after.length).toBeGreaterThan(1);
  expect(after.length).toBeLessThan(before.length + 1);
  expect(after[0]).toBe(bodyPartNodeId('long', 0));
  expect(readPartitionedNodeBody(connection.driver, 'long')).toBe(converted(body));
  for (const id of after) expect(utf8ByteLength(read(connection, id).content)).toBeLessThanOrEqual(TEXT_BODY_MAX_BYTES);
  for (const id of before.filter(id => !after.includes(id))) expect(read(connection, id).content).toBe('');
  for (const text of ['middle mark', 'closing mark']) {
    expect(quoted(connection, `long:${text}`)).toMatchObject({ parentId: partHolding(connection, 'long', text), text });
  }
  const closing = partHolding(connection, 'long', 'closing mark');
  expect(loadDesktopReadingResume(connection.driver, closing)!.offset)
    .toBe(read(connection, closing).content.indexOf('closing mark'));
});

it('splits a trashed long material again without taking it out of Trash', () => {
  let connection = initializeDatabase();
  const body = `${words('alpha', 700_000)}\n\n${image('a', 600_000)}\n\n${words('beta', 700_000)}\n\nmiddle mark\n\nend`;
  addMaterial(connection, 'old', body, ['middle mark', 'end']);
  softDeleteNodes(connection.driver, { nodeIds: ['old:end'], deletedAt: WRITTEN });
  partitionStoredNodeBody(connection.driver, 'old', WRITTEN);
  softDeleteNodes(connection.driver, {
    nodeIds: ['old', ...readBodyPartIds(connection.driver, 'old'), 'old:middle mark'], deletedAt: TRASHED });

  connection = upgrade();

  expect(read(connection, 'old')).toMatchObject({ content: '', deleted_at: TRASHED });
  const parts = connection.sqlite.prepare(
    "SELECT id, content FROM nodes WHERE parent_id = 'old' AND content <> '' ORDER BY id").all() as
    Array<{ id: string; content: string }>;
  expect(parts.map(part => part.content).join('')).toBe(converted(body));
  for (const part of parts) expect(read(connection, part.id).deleted_at).toBe(TRASHED);
  expect(quoted(connection, 'old:middle mark').text).toBe('middle mark');
  expect(quoted(connection, 'old:end').text).toBe('end');
});

it('clears what a removed part left of a cut image, without touching excerpts that quote it', () => {
  let connection = initializeDatabase();
  for (const id of ['headless', 'tailless']) {
    addMaterial(connection, id, BODY, ['closing mark', 'middle mark'].filter(text => text !== 'middle mark' || id === 'tailless'));
    upgradeSplit(connection, id, BODY);
  }
  const removed = [readBodyPartIds(connection.driver, 'headless')[0]!, readBodyPartIds(connection.driver, 'tailless')[1]!];
  const remains = read(connection, readBodyPartIds(connection.driver, 'tailless')[0]!).content;
  const excerpt = remains.slice(remains.lastIndexOf('![b]'), remains.lastIndexOf('![b]') + 2000);
  add(connection, 'excerpt', excerpt, 'tailless', { from: 0, text: 'x' });
  softDeleteNodes(connection.driver, { nodeIds: removed, deletedAt: TRASHED });

  connection = upgrade();

  expect(read(connection, 'headless').content).toBe('[Image could not be imported]\n\nclosing mark');
  expect(quoted(connection, 'headless:closing mark').text).toBe('closing mark');
  const tailless = read(connection, 'tailless').content;
  expect(tailless).toMatch(/middle mark\n\n\[Image could not be imported\]$/);
  expect(tailless).not.toContain('data:');
  expect(quoted(connection, 'tailless:middle mark').text).toBe('middle mark');
  expect(read(connection, 'excerpt').content).toBe(excerpt);
});

it('keeps the parts when an unconvertible image is too large, converting the other images in place', () => {
  let connection = initializeDatabase();
  const svg = `![big](data:image/svg+xml;base64,${Buffer.from(`<svg>${' '.repeat(900_000)}</svg>`).toString('base64')})`;
  const body = `${image('a', 600_000)}\n\nmiddle mark\n\n${svg}\n\nclosing mark`;
  addMaterial(connection, 'vector', body, []);
  partitionStoredNodeBody(connection.driver, 'vector', WRITTEN);
  const before = readBodyPartIds(connection.driver, 'vector');

  connection = upgrade();

  expect(readBodyPartIds(connection.driver, 'vector')).toEqual(before);
  const joined = readPartitionedNodeBody(connection.driver, 'vector');
  expect(joined).toContain(svg);
  expect(joined).not.toContain('data:image/png');
  expect(joined).not.toContain('[Image could not be imported]');
});
