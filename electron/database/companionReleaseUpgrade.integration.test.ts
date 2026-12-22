// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

import Database from 'better-sqlite3';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { bootstrapCompanionDatabase } from '../../lib/core/database/companionDatabaseLifecycle.js';
import { COMPANION_DATABASE_VERSION } from '../../lib/platform/nativeCompanionContract.js';

import { createBetterSqliteDbPort } from './betterSqliteDbPort.js';
import { readSchemaShape } from './localDerivedIndexMigration.testSupport.js';

/** Phone libraries written by the tagged releases; see scripts/database/generate-companion-release-fixtures.mjs. */
const FIXTURE_ROOT = path.resolve('electron/database/fixtures/companion-releases');
const { libraries } = JSON.parse(fs.readFileSync(path.join(FIXTURE_ROOT, 'manifest.json'), 'utf8')) as {
  libraries: { release: string; version: number }[];
};

/**
 * Known differences from a new library. The integer review columns keep fractions, and the older version triggers
 * only skip comparing two fields between copies of one version, so neither changes what the app reads.
 */
const KNOWN_DIFFERENCES = [
  'table:node_review',
  ...['node_sync_versions', 'node_sync_tombstones'].flatMap(table => ['insert', 'update', 'update_same_key', 'delete']
    .map(action => `trigger:trg_framed_inventory_${table}_${action}`))
];

const closers: Array<() => void> = [];
afterEach(() => { for (const close of closers.splice(0)) close(); });

function openFile(bytes?: Buffer) {
  fs.mkdirSync(path.resolve('.tmp/artifacts'), { recursive: true });
  const root = fs.mkdtempSync(path.resolve('.tmp/artifacts/companion-release-'));
  const file = path.join(root, 'library.db');
  if (bytes) fs.writeFileSync(file, bytes);
  const sqlite = new Database(file);
  closers.push(() => { sqlite.close(); fs.rmSync(root, { force: true, recursive: true }); });
  return sqlite;
}

function launch(sqlite: Database.Database, extra = {}) {
  return bootstrapCompanionDatabase(createBetterSqliteDbPort(sqlite), {
    allowCreate: false, expectedHostName: 'Phone', inventoryResourceStorageKeys: async () => [],
    now: '2026-12-22T00:00:00.000Z', ...extra
  });
}

const release = (name: string) => openFile(gunzipSync(fs.readFileSync(path.join(FIXTURE_ROOT, `${name}.db.gz`))));
const parentLookup = (sqlite: Database.Database) =>
  (sqlite.prepare('EXPLAIN QUERY PLAN SELECT version_id FROM node_sync_versions WHERE parent_version_id = ?')
    .all('v') as { detail: string }[]).map(step => step.detail).join('\n');
const shape = (sqlite: Database.Database) =>
  new Map(readSchemaShape(sqlite).map(item => [`${item.type}:${item.name}`, JSON.stringify(item)]));

describe.each(libraries)('a phone library written by $release', ({ release: name, version }) => {
  let current: Map<string, string>;
  beforeAll(async () => {
    const sqlite = openFile();
    await launch(sqlite, { allowCreate: true });
    current = shape(sqlite);
  });

  it('upgrades with its contents intact', async () => {
    const sqlite = release(name);
    expect(sqlite.pragma('user_version', { simple: true })).toBe(version);
    await launch(sqlite);

    expect(sqlite.pragma('user_version', { simple: true })).toBe(COMPANION_DATABASE_VERSION);
    expect(sqlite.pragma('integrity_check', { simple: true })).toBe('ok');
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    expect(parentLookup(sqlite)).toContain('idx_node_sync_versions_parent');
    expect(sqlite.prepare(`SELECT id, parent_id, content, frontmatter, reveal FROM nodes
      WHERE id != 'special-inbox' ORDER BY id`).all()).toEqual([
      { id: 'article', parent_id: null, content: 'A paragraph with a highlight inside.',
        frontmatter: '---\ntitle: x\n---\n', reveal: null },
      { id: 'card', parent_id: 'article', content: 'highlight', frontmatter: null, reveal: 'answer' },
      { id: 'plain', parent_id: null, content: 'Only text', frontmatter: null, reveal: null }
    ]);
    const anchor = JSON.parse(sqlite.prepare("SELECT anchor_link FROM nodes WHERE id = 'card'").pluck().get() as string);
    expect('A paragraph with a highlight inside.'.slice(anchor.locator.from, anchor.locator.to)).toBe('highlight');
    expect(sqlite.prepare('SELECT node_id, due, reps FROM node_review').all())
      .toEqual([{ node_id: 'card', due: '2026-10-02T00:00:00.000Z', reps: 0 }]);
    expect(sqlite.prepare('SELECT node_id, reading_position FROM node_reading_host_state').all())
      .toEqual([{ node_id: 'article', reading_position: 5 }]);
    expect(sqlite.prepare("SELECT value_json FROM setting_records WHERE key = 'display_language'").pluck().get()).toBe('"en"');
  });

  it('ends with the schema a new library has, apart from the known differences', async () => {
    const sqlite = release(name);
    await launch(sqlite);
    const upgraded = shape(sqlite);
    const names = new Set([...current.keys(), ...upgraded.keys()]);
    const different = [...names].filter(key => upgraded.get(key) !== current.get(key));
    expect(different.filter(key => !KNOWN_DIFFERENCES.includes(key))).toEqual([]);
  });

  it('is left as it was when the upgrade fails', async () => {
    const sqlite = release(name);
    const rows = () => sqlite.prepare('SELECT * FROM nodes ORDER BY id').all();
    const before = { rows: rows(), shape: shape(sqlite) };
    await expect(launch(sqlite, { beforeVersionCommit: () => { throw new Error('upgrade stopped'); } }))
      .rejects.toThrow('upgrade stopped');
    expect(sqlite.pragma('user_version', { simple: true })).toBe(version);
    expect({ rows: rows(), shape: shape(sqlite) }).toEqual(before);
  });
});

// The version 59 table rebuild left phones upgraded by an earlier app without the index.
it('puts the version parent index back into an already upgraded phone library', async () => {
  const sqlite = openFile();
  await launch(sqlite, { allowCreate: true });
  sqlite.exec('DROP INDEX idx_node_sync_versions_parent');
  sqlite.pragma('user_version = 132');
  await launch(sqlite);
  expect(sqlite.pragma('user_version', { simple: true })).toBe(COMPANION_DATABASE_VERSION);
  expect(COMPANION_DATABASE_VERSION).toBeGreaterThan(132);
  expect(parentLookup(sqlite)).toContain('idx_node_sync_versions_parent');
});
