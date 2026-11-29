// @vitest-environment node
import { promises as fs } from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';

import { bodyPartPrefix } from '../../lib/core/database/bodyPartitionIdentity.js';
import { storedDataImageMigrationTarget } from '../database/storedDataImageMigrationVersion.js';

import {
  createDesktopFramedSyncTwoProcessFixture, type DesktopFramedSyncFixtureProcess
} from './desktopFramedSyncTwoProcess.testSupport.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=';
const BODY = `start\n\n![One](data:image/png;base64,${PNG})\n\nquoted words\n\ntail`;
const DELETED = '2026-10-06T00:00:00.000Z';
const PART = `${bodyPartPrefix('t900-book')}000000000001`;

let root = '';
const processes: DesktopFramedSyncFixtureProcess[] = [];
afterEach(async ({ task }) => {
  await Promise.allSettled(processes.splice(0).map((process) => process.close()));
  if (root && task.result?.state !== 'fail') await fs.rm(root, { force: true, recursive: true });
  root = '';
});

type Fixture = Awaited<ReturnType<typeof createDesktopFramedSyncTwoProcessFixture>>;

// Two devices that already agree on a library holding inline images, before either one upgrades.
async function synchronizedLibraries() {
  const fixture = await createDesktopFramedSyncTwoProcessFixture(undefined, true, true);
  root = fixture.root;
  processes.push(fixture.left, fixture.right);
  const from = BODY.indexOf('quoted words');
  await fixture.left.seed({ nodeId: 't900-topic', title: 'Topic', content: BODY });
  await fixture.left.seed({ nodeId: 't900-quote', title: 'Quote', content: 'quoted words', parentNodeId: 't900-topic',
    anchorLink: { id: 't900-quote', kind: 'highlight', locator: { from, to: from + 12, originalText: 'quoted words' } } });
  await fixture.left.seed({ nodeId: 't900-trashed', title: 'Trashed', content: BODY });
  await fixture.left.invoke('trash', { nodeId: 't900-trashed', deletedAt: DELETED });
  // An automatic split that cut the image in half, as the released upgrade did.
  const cut = BODY.indexOf(PNG) + 40;
  await fixture.left.seed({ nodeId: 't900-book', title: 'Book', content: BODY.slice(0, cut) });
  await fixture.left.seed({ nodeId: PART, title: 'Book 2', content: BODY.slice(cut), parentNodeId: 't900-book' });
  await fixture.left.synchronize(fixture.rightSnapshot.origin);
  await fixture.right.synchronize(fixture.leftSnapshot.origin);
  return fixture;
}

function markOlder(databasePath: string) {
  const sqlite = new Database(databasePath, { fileMustExist: true });
  try { sqlite.pragma(`user_version = ${storedDataImageMigrationTarget() - 1}`); } finally { sqlite.close(); }
}

async function upgrade(fixture: Fixture, side: 'left' | 'right') {
  await fixture[side].close();
  const snapshot = side === 'left' ? fixture.leftSnapshot : fixture.rightSnapshot;
  markOlder(snapshot.databasePath);
  const restarted = await (side === 'left' ? fixture.restartLeft() : fixture.restartRight());
  processes.push(restarted.process);
  return restarted.snapshot;
}

function read(databasePath: string) {
  const sqlite = new Database(databasePath, { fileMustExist: true, readonly: true });
  try {
    return {
      nodes: sqlite.prepare(`SELECT id, content, anchor_link, deleted_at, current_version_id, resource_references
        FROM nodes WHERE id LIKE 't900-%' OR id = ? ORDER BY id`).all(PART) as Array<{ id: string; content: string;
        deleted_at: string | null; current_version_id: string; resource_references: string }>,
      conflicts: sqlite.prepare('SELECT * FROM node_sync_conflicts').all(),
      alternatives: sqlite.prepare('SELECT * FROM node_text_alternatives').all()
    };
  } finally { sqlite.close(); }
}

const assets = (stateRoot: string) => fs.readdir(path.join(stateRoot, 'documents', 'Foliole', 'Assets'));

it('converges without candidates when both devices upgrade on their own', { meta: { calibratedMs: 60_000 } }, async () => {
  const fixture = await synchronizedLibraries();
  const left = await upgrade(fixture, 'left');
  const right = await upgrade(fixture, 'right');
  const upgraded = [read(left.databasePath), read(right.databasePath)];
  // Each device writes its own version ids; everything the user sees is identical.
  const visible = (library: ReturnType<typeof read>) =>
    library.nodes.map((node) => ({ ...node, current_version_id: '' }));
  expect(visible(upgraded[1]!)).toEqual(visible(upgraded[0]!));

  const { left: a, right: b } = fixture;
  await a.synchronize(right.origin);
  await b.synchronize(left.origin);

  const [first, second] = [read(left.databasePath), read(right.databasePath)];
  expect(second).toEqual(first);
  console.log('RESULT', JSON.stringify({ upgraded: upgraded.map((l) => l.nodes.map((n) => [n.id, n.current_version_id])),
    first: first.nodes.map((n) => [n.id, n.current_version_id]), conflicts: first.conflicts, alternatives: first.alternatives }));
  expect(visible(first)).toEqual(visible(upgraded[0]!));
  expect(first.conflicts).toEqual([]);
  expect(first.alternatives).toEqual([]);
  const node = (id: string) => first.nodes.find((candidate) => candidate.id === id)!;
  expect(first.nodes.map(({ id }) => id)).toEqual([PART, 't900-book', 't900-quote', 't900-topic', 't900-trashed']);
  const { content } = node('t900-topic');
  expect(content).toContain('](asset://');
  expect(node('t900-trashed')).toMatchObject({ deleted_at: DELETED, content });
  expect(node('t900-book')).toMatchObject({ deleted_at: null, content });
  expect(node(PART)).toMatchObject({ content: '', deleted_at: expect.any(String) });
  expect(await assets(left.stateRoot)).toHaveLength(1);
  expect(await assets(right.stateRoot)).toEqual(await assets(left.stateRoot));
});

// The edit and the upgrade both start from the same text, so the other text is kept beside it.
it('keeps an edit made on the device that had not upgraded yet', { meta: { calibratedMs: 60_000 } }, async () => {
  const fixture = await synchronizedLibraries();
  const left = await upgrade(fixture, 'left');
  const edited = `${BODY}\n\nwritten before upgrading`;
  await fixture.right.seed({ nodeId: 't900-topic', title: 'Topic', content: edited, updatedAt: '2026-10-07T00:00:00.000Z' });
  await fixture.right.synchronize(left.origin);
  await fixture.left.synchronize(fixture.rightSnapshot.origin);

  const right = await upgrade(fixture, 'right');
  await fixture.right.synchronize(left.origin);
  await fixture.left.synchronize(right.origin);

  const [first, second] = [read(left.databasePath), read(right.databasePath)];
  expect(second.nodes).toEqual(first.nodes);
  const { content } = first.nodes.find((node) => node.id === 't900-topic')!;
  expect(content).toContain('](asset://');
  expect(content).toContain('written before upgrading');
  expect(first.conflicts).toEqual([]);
  expect(first.alternatives).toMatchObject([{ node_id: 't900-topic',
    body_text: content.replace('\n\nwritten before upgrading', '') }]);
});
