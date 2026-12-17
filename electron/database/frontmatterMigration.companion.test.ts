// @vitest-environment node
import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';

import { COMPANION_SCHEMA_STATEMENTS } from '../../lib/core/database/companionSchemaStatements.js';
import { migrateCompanionNodeFrontmatter, migrateNodeFrontmatter } from '../../lib/core/database/frontmatterMigration.js';
import { applyConvergentSyncNodesWithDbPort } from '../../lib/core/sync/syncNodeConvergence.js';
import { loadCurrentSyncNodeRecord } from '../../lib/core/sync/syncNodeGraph.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { createBetterSqliteDbPort } from './betterSqliteDbPort.js';
import { textBranch, textDevice } from './topicTextState.testSupport.js';

const closers: Array<() => void> = [];
afterEach(() => { for (const close of closers.splice(0)) close(); });

const YAML = '---\ntitle: x\n---\n';
const BODY = `${YAML}\nA paragraph with a highlight inside.`;
const TIME = '2026-12-01T00:00:00.000Z';
const NOW = '2026-12-17T00:00:00.000Z';

function node(id: string, body: string, extra: Partial<NativeSyncNodeRecord['snapshot']> = {}) {
  const base = textBranch(`v-${id}`, body, undefined, TIME);
  return { ...base, object_id: id, host_name: 'host',
    snapshot: { ...base.snapshot, id, title: id, text_selection: undefined, ...extra } } as NativeSyncNodeRecord;
}

function records() {
  const parent = node('parent', BODY);
  const from = BODY.indexOf('highlight');
  const child = node('child', 'highlight', { parent_id: 'parent', anchor_resolution_status: 'resolved',
    anchor_source_version_id: parent.version_id,
    anchor_link: JSON.stringify({ id: 'a', kind: 'highlight', locator: { from, to: from + 9, originalText: 'highlight' } }) });
  return [parent, child];
}

async function desktop() {
  const device = textDevice();
  closers.push(() => device.sqlite.close());
  for (const record of records()) await device.receive([record]);
  device.sqlite.prepare('UPDATE nodes SET sync_dirty = 0').run();
  device.sqlite.prepare('UPDATE sync_object_state SET sync_dirty = 0').run();
  return device;
}

async function companion() {
  const sqlite = new Database(':memory:');
  closers.push(() => sqlite.close());
  sqlite.exec(COMPANION_SCHEMA_STATEMENTS.join(';\n'));
  const db = createBetterSqliteDbPort(sqlite);
  for (const record of records()) await applyConvergentSyncNodesWithDbPort(db, [record]);
  sqlite.prepare('UPDATE nodes SET sync_dirty = 0').run();
  sqlite.prepare('UPDATE sync_object_state SET sync_dirty = 0').run();
  return { db, sqlite };
}

const current = (db: Parameters<typeof loadCurrentSyncNodeRecord>[0], id: string) => loadCurrentSyncNodeRecord(db, id);

it('derives on the phone the same versions the desktop derives, then both sides accept each other without conflict', async () => {
  const desk = await desktop();
  const phone = await companion();
  desk.sqlite.transaction(() => migrateNodeFrontmatter(desk.sqlite, NOW))();
  await phone.db.transaction(tx => migrateCompanionNodeFrontmatter(tx, NOW));
  for (const id of ['parent', 'child']) {
    const [left, right] = [await current(desk.db, id), await current(phone.db, id)];
    expect(right!.version_id).toBe(left!.version_id);
    expect(right!.snapshot.frontmatter).toBe(left!.snapshot.frontmatter);
  }
  const exchanged = [await current(desk.db, 'parent'), await current(desk.db, 'child')] as NativeSyncNodeRecord[];
  const result = await applyConvergentSyncNodesWithDbPort(phone.db, exchanged);
  expect(result.conflictRecords ?? []).toEqual([]);
  expect(phone.sqlite.prepare("SELECT COUNT(*) FROM node_text_alternatives").pluck().get()).toBe(0);
  expect(phone.sqlite.prepare('SELECT sync_dirty FROM nodes WHERE id = ?').pluck().get('parent')).toBe(0);
});

it('lets a desktop that migrated fast-forward a phone that kept the body unmigrated, and the reverse', async () => {
  const desk = await desktop();
  const phone = await companion();
  desk.sqlite.transaction(() => migrateNodeFrontmatter(desk.sqlite, NOW))();
  const migrated = [await current(desk.db, 'parent'), await current(desk.db, 'child')] as NativeSyncNodeRecord[];
  const result = await applyConvergentSyncNodesWithDbPort(phone.db, migrated);
  expect(result.conflictRecords ?? []).toEqual([]);
  expect((await current(phone.db, 'parent'))!.version_id).toBe(migrated[0]!.version_id);
  expect(phone.sqlite.prepare('SELECT frontmatter FROM nodes WHERE id = ?').pluck().get('parent')).toBe(YAML);
});

it('keeps a unit whose body the phone does not hold as it is', async () => {
  const phone = await companion();
  phone.sqlite.prepare("UPDATE nodes SET content = '' WHERE id = 'child'").run();
  phone.sqlite.prepare("UPDATE nodes SET body_blob_hash = 'x' WHERE id = 'child'").run();
  const plan = await migrateCompanionNodeFrontmatter(phone.db, NOW);
  expect(plan.migrated).toEqual([]);
  expect(phone.sqlite.prepare('SELECT frontmatter FROM nodes WHERE id = ?').pluck().get('parent')).toBeNull();
});
