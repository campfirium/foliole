// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import { migrateNodeFrontmatter } from '../../lib/core/database/frontmatterMigration.js';
import { loadCurrentSyncNodeRecord } from '../../lib/core/sync/syncNodeGraph.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { textBranch, textDevice } from './topicTextState.testSupport.js';

const devices: ReturnType<typeof textDevice>[] = [];
afterEach(() => { for (const device of devices.splice(0)) device.sqlite.close(); });

const YAML = '---\ntitle: x\nauthor: [[张三]]\n---\n';
const BODY = `${YAML}\nFirst paragraph with a highlight inside.`;
const NOW = '2026-12-17T00:00:00.000Z';

function node(id: string, body: string, extra: Partial<NativeSyncNodeRecord['snapshot']> = {}): NativeSyncNodeRecord {
  const base = textBranch(`v-${id}`, body, undefined, '2026-12-01T00:00:00.000Z');
  return { ...base, object_id: id, host_name: 'host', snapshot: { ...base.snapshot, id, title: id,
    text_selection: undefined as never, ...extra } };
}

function fixture() {
  const parent = node('parent', BODY);
  const from = BODY.indexOf('highlight');
  const child = node('child', 'highlight', { parent_id: 'parent', anchor_resolution_status: 'resolved',
    anchor_source_version_id: parent.version_id,
    anchor_link: JSON.stringify({ id: 'a', kind: 'highlight', locator: { from, to: from + 9, originalText: 'highlight' } }) });
  return { parent, child };
}

async function loaded() {
  const device = textDevice();
  devices.push(device);
  const { parent, child } = fixture();
  await device.receive([parent]);
  await device.db.run('UPDATE nodes SET sync_dirty = 0');
  await loadCurrentSyncNodeRecord(device.db, 'parent');
  await (await import('../../lib/core/sync/syncNodeConvergence.js')).applyConvergentSyncNodesWithDbPort(device.db, [child]);
  device.sqlite.prepare('UPDATE nodes SET sync_dirty = 0').run();
  device.sqlite.prepare('UPDATE sync_object_state SET sync_dirty = 0').run();
  return device;
}

const migrate = (device: ReturnType<typeof textDevice>) =>
  device.sqlite.transaction(() => migrateNodeFrontmatter(device.sqlite, NOW))();
const row = (device: ReturnType<typeof textDevice>, id: string) =>
  device.sqlite.prepare('SELECT * FROM nodes WHERE id = ?').get(id) as Record<string, unknown>;

it('moves the block into the field, keeps the old version in history and moves the child anchor with it', async () => {
  const device = await loaded();
  const before = row(device, 'parent');
  device.sqlite.prepare("INSERT INTO node_reading_host_state (node_id, host_name, reading_position, updated_at) VALUES ('parent','h',? ,'t')")
    .run(YAML.length + 5);
  const plan = migrate(device);
  expect(plan.skipped).toEqual([]);
  const parent = row(device, 'parent');
  expect(parent.frontmatter).toBe(YAML);
  expect(parent.content).toBe(BODY.slice(YAML.length));
  expect(`${parent.frontmatter as string}${parent.content as string}`).toBe(BODY);
  expect(parent.current_version_id).not.toBe(before.current_version_id);
  expect(parent.sync_dirty).toBe(0);
  const history = device.sqlite.prepare('SELECT parent_version_id FROM node_sync_version_parents WHERE version_id = ?')
    .all(parent.current_version_id) as { parent_version_id: string }[];
  expect(history).toEqual([{ parent_version_id: before.current_version_id }]);
  const child = row(device, 'child');
  const locator = (JSON.parse(child.anchor_link as string) as { locator: { from: number; to: number } }).locator;
  expect((parent.content as string).slice(locator.from, locator.to)).toBe('highlight');
  expect(child.anchor_source_version_id).toBe(parent.current_version_id);
  expect(child.sync_dirty).toBe(0);
  const states = device.sqlite.prepare("SELECT sync_dirty FROM sync_object_state WHERE object_type = 'node'").all() as { sync_dirty: number }[];
  expect(states.every(state => state.sync_dirty === 0)).toBe(true);
  expect(device.sqlite.prepare("SELECT reading_position FROM node_reading_host_state WHERE node_id='parent'").get())
    .toEqual({ reading_position: 5 });
  const pending = device.sqlite.prepare("SELECT target_id FROM search_index_invalidations WHERE status='pending' ORDER BY target_id").all();
  expect(pending).toEqual([{ target_id: 'child' }, { target_id: 'parent' }]);
});

it('derives the same versions on a second device and does nothing on a rerun', async () => {
  const first = await loaded();
  const second = await loaded();
  migrate(first);
  migrate(second);
  for (const id of ['parent', 'child']) {
    expect(row(second, id).current_version_id).toBe(row(first, id).current_version_id);
  }
  const rerun = migrate(first);
  expect(rerun.migrated).toEqual([]);
  expect(row(first, 'parent').frontmatter).toBe(YAML);
});

it('rolls back every node when the migration fails part way, then succeeds on rerun', async () => {
  const device = await loaded();
  const before = [row(device, 'parent'), row(device, 'child')];
  device.sqlite.exec(`CREATE TRIGGER trap BEFORE UPDATE ON nodes WHEN NEW.id = 'child'
    BEGIN SELECT RAISE(ABORT, 'trap'); END`);
  expect(() => migrate(device)).toThrow('trap');
  expect([row(device, 'parent'), row(device, 'child')]).toEqual(before);
  device.sqlite.exec('DROP TRIGGER trap');
  expect(migrate(device).migrated).toHaveLength(2);
});

it('migrates a trashed node and keeps it trashed', async () => {
  const device = textDevice();
  devices.push(device);
  const trashed = node('gone', BODY, { deleted_at: '2026-12-01T00:00:00.000Z' });
  await device.receive([trashed]);
  migrate(device);
  const gone = row(device, 'gone');
  expect(gone.frontmatter).toBe(YAML);
  expect(gone.deleted_at).toBe('2026-12-01T00:00:00.000Z');
});

/** Anchor repair rewrites the child row on this device without publishing a version. */
function staleVersionAnchor(device: ReturnType<typeof textDevice>, anchorLink: string | null) {
  device.sqlite.prepare(`UPDATE node_sync_versions SET snapshot_json = json_set(snapshot_json, '$.anchor_link', ?)
    WHERE version_id = (SELECT current_version_id FROM nodes WHERE id = 'child')`).run(anchorLink);
}

const highlighted = (device: ReturnType<typeof textDevice>) => {
  const { locator } = JSON.parse(row(device, 'child').anchor_link as string) as { locator: { from: number; to: number } };
  return (row(device, 'parent').content as string).slice(locator.from, locator.to);
};

it.each([
  ['records an older position', JSON.stringify({ id: 'a', kind: 'highlight',
    locator: { from: YAML.length + 1, to: YAML.length + 10, originalText: 'highlight' } })],
  ['has no anchor at all', null]
])('moves the anchor this device shows when the current version %s', async (_name, versionAnchor) => {
  const device = await loaded();
  staleVersionAnchor(device, versionAnchor);
  migrate(device);
  expect(highlighted(device)).toBe('highlight');
});

it('leaves facts kept only on the node row as they are', async () => {
  const device = await loaded();
  device.sqlite.prepare(`UPDATE nodes SET import_source_fingerprint = 'source', import_content_fingerprint = 'content',
    title = 'renamed here', updated_at = '2026-12-02T00:00:00.000Z', sync_dirty = 1 WHERE id = 'parent'`).run();
  migrate(device);
  expect(row(device, 'parent')).toMatchObject({ frontmatter: YAML, import_source_fingerprint: 'source',
    import_content_fingerprint: 'content', title: 'renamed here', updated_at: '2026-12-02T00:00:00.000Z', sync_dirty: 1 });
});

it('unlocates a row anchor that reaches into the block', async () => {
  const device = await loaded();
  device.sqlite.prepare(`UPDATE nodes SET anchor_link = json_set(anchor_link, '$.locator.from', 0) WHERE id = 'child'`).run();
  migrate(device);
  const child = row(device, 'child');
  expect(JSON.parse(child.anchor_link as string)).toEqual({ id: 'a', kind: 'highlight' });
  expect(child.anchor_resolution_status).toBe('unmapped_missing');
});

it('leaves a node whose current version stored no snapshot as it is while moving the others', async () => {
  const device = await loaded();
  const before = row(device, 'child');
  device.sqlite.prepare("UPDATE node_sync_versions SET snapshot_json = NULL WHERE object_id = 'child'").run();
  migrate(device);
  expect(row(device, 'parent').frontmatter).toBe(YAML);
  expect(row(device, 'child').current_version_id).toBe(before.current_version_id);
});
