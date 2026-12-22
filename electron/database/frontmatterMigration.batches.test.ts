// @vitest-environment node
import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';

import { COMPANION_SCHEMA_STATEMENTS } from '../../lib/core/database/companionSchemaStatements.js';
import { migrateCompanionNodeFrontmatter } from '../../lib/core/database/frontmatterMigration.js';
import { planFrontmatterMigration } from '../../lib/core/database/frontmatterMigrationPlan.js';
import type { DbPort } from '../../lib/core/sync/dbPort.js';
import { applyConvergentSyncNodesWithDbPort } from '../../lib/core/sync/syncNodeConvergence.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { createBetterSqliteDbPort } from './betterSqliteDbPort.js';
import { textBranch } from './topicTextState.testSupport.js';

const closers: Array<() => void> = [];
afterEach(() => { for (const close of closers.splice(0)) close(); });

const YAML = '---\ntitle: x\n---\n';
const NOW = '2026-12-17T00:00:00.000Z';
const MEGABYTE = 1024 * 1024;

function node(id: string, body: string, extra: Partial<NativeSyncNodeRecord['snapshot']> = {}) {
  const base = textBranch(`v-${id}`, body, undefined, '2026-12-01T00:00:00.000Z');
  return { ...base, object_id: id, host_name: 'host',
    snapshot: { ...base.snapshot, id, title: id, text_selection: undefined, ...extra } } as NativeSyncNodeRecord;
}

function highlight(id: string, body: string, parent: NativeSyncNodeRecord) {
  const from = parent.body_text!.lastIndexOf('highlight');
  return node(id, body, { parent_id: parent.object_id, anchor_resolution_status: 'resolved',
    anchor_source_version_id: parent.version_id,
    anchor_link: JSON.stringify({ id, kind: 'highlight', locator: { from, to: from + 9, originalText: 'highlight' } }) });
}

async function library(records: readonly NativeSyncNodeRecord[]) {
  const sqlite = new Database(':memory:');
  closers.push(() => sqlite.close());
  sqlite.exec(COMPANION_SCHEMA_STATEMENTS.join(';\n'));
  const db = createBetterSqliteDbPort(sqlite);
  for (const record of records) await applyConvergentSyncNodesWithDbPort(db, [record]);
  return { db, sqlite };
}

/** Records how much text each single read hands to the app at once. */
function measured(db: DbPort, reads: number[]): DbPort {
  return { ...db, query: async (sql, params) => {
    const rows = await db.query(sql, params);
    reads.push(rows.reduce((sum, row) => sum + Object.values(row).reduce<number>((size, value) =>
      size + (typeof value === 'string' ? value.length : 0), 0), 0));
    return rows as never;
  } };
}

it('never reads the bodies of a large library at once', async () => {
  const records = Array.from({ length: 12 }, (_, index) =>
    node(`with-${String(index).padStart(2, '0')}`, `${YAML}${'a'.repeat(MEGABYTE)}`));
  const plain = Array.from({ length: 6 }, (_, index) => node(`plain-${index}`, `text\n---\n${'b'.repeat(MEGABYTE)}`));
  const { db, sqlite } = await library([...records, ...plain]);
  const reads: number[] = [];

  const result = await db.transaction(tx => migrateCompanionNodeFrontmatter(measured(tx, reads), NOW));

  expect(result.migrated).toHaveLength(12);
  expect(sqlite.prepare("SELECT COUNT(*) FROM nodes WHERE frontmatter = ?").pluck().get(YAML)).toBe(12);
  expect(Math.max(...reads)).toBeLessThan(4 * MEGABYTE);
  expect(reads.reduce((sum, size) => sum + size, 0)).toBeLessThan(14 * MEGABYTE);
});

it('derives the same versions in batches as one plan over the whole library', async () => {
  const filler = 'c'.repeat(700_000);
  const root = node('m-root', `${YAML}${filler} highlight`);
  // Sorted before its parent and itself carrying a block: its successor depends on the parent's successor.
  const middle = highlight('a-middle', `${YAML}${filler} highlight`, root);
  const leaf = highlight('z-leaf', 'highlight', middle);
  const many = Array.from({ length: 450 }, (_, index) => highlight(`h-${index}`, 'highlight', root));
  const others = Array.from({ length: 6 }, (_, index) => node(`other-${index}`, `${YAML}${index}${filler}`));
  const unlinked = node('unlinked', 'child without an anchor', { parent_id: 'm-root' });
  const records = [root, middle, leaf, ...many, ...others, unlinked, node('unclosed', '---\nnever closed')];
  const { db, sqlite } = await library(records);
  const expected = planFrontmatterMigration(records).migrated.map(step => [step.nodeId, step.record.version_id]);

  await db.transaction(tx => migrateCompanionNodeFrontmatter(tx, NOW));

  const actual = sqlite.prepare("SELECT id, current_version_id FROM nodes WHERE current_version_id <> 'v-' || id ORDER BY id")
    .raw().all();
  expect(actual).toEqual(expected);
  expect(actual).toHaveLength(459);
  expect(sqlite.prepare("SELECT anchor_source_version_id FROM nodes WHERE id = 'z-leaf'").pluck().get())
    .toBe(sqlite.prepare("SELECT current_version_id FROM nodes WHERE id = 'a-middle'").pluck().get());
});

it('finds a block behind every kind of whitespace the block rule accepts', async () => {
  const spaces = Array.from({ length: 0xffff }, (_, index) => String.fromCharCode(index + 1))
    .filter(char => char !== '\n' && char.trim() === '');
  const records = spaces.map((char, index) => node(`space-${index}`, `${char}---\ntitle: x\n---\nbody`));
  const { db } = await library(records);
  const result = await db.transaction(tx => migrateCompanionNodeFrontmatter(tx, NOW));
  expect(result.migrated).toHaveLength(planFrontmatterMigration(records).migrated.length);
  expect(result.migrated).toHaveLength(spaces.length);
});

it('leaves the whole library as it was when a later batch fails', async () => {
  const { db, sqlite } = await library(Array.from({ length: 6 }, (_, index) =>
    node(`n-${index}`, `${YAML}${index}${'a'.repeat(MEGABYTE)}`)));
  sqlite.exec(`CREATE TRIGGER trap BEFORE UPDATE OF content ON nodes WHEN OLD.id = 'n-5' BEGIN SELECT RAISE(ABORT, 'trap'); END`);
  await expect(db.transaction(tx => migrateCompanionNodeFrontmatter(tx, NOW))).rejects.toThrow('trap');
  expect(sqlite.prepare('SELECT COUNT(*) FROM nodes WHERE frontmatter IS NOT NULL').pluck().get()).toBe(0);
});
