// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { syncGroupCoverageKey } from '../../lib/core/sync/syncGroupCoverageStore.js';
import { collectSyncGroupHistory } from '../../lib/core/sync/syncHistoryCollection.js';

import { mergeFixture, permanentlyDelete, version } from './syncGroupMerge.testSupport.js';

vi.mock('electron', () => ({}));

const HOUR = 60 * 60_000;
const MEMBERS = ['source', 'target', 'observer'];
let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

const fromNow = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

/** Every member owns what every other member had made before the given time. */
function cover(at: string, behind: Record<string, string> = {}) {
  const cells = Object.fromEntries(MEMBERS.map((holder) => [holder, Object.fromEntries(MEMBERS
    .filter((origin) => origin !== holder).map((origin) => [origin, behind[holder] ?? behind[origin] ?? at]))]));
  fixture.joiner.sqlite.prepare('INSERT OR REPLACE INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)')
    .run(syncGroupCoverageKey('group'), JSON.stringify({ basis: '', cells }), at);
}

const collect = () => collectSyncGroupHistory((write) => write(fixture.joiner.db), 'group');
const mergeKeys = () => fixture.joiner.sqlite.prepare(
  "SELECT key FROM sync_group_metadata WHERE key LIKE 'sync\\_group\\_merge%' ESCAPE '\\' ORDER BY key").pluck().all();
const setRow = (key: string, value: string, at: string) => fixture.joiner.sqlite
  .prepare('INSERT OR REPLACE INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)').run(key, value, at);

async function mergedWithContent() {
  await fixture.share(version('shared', 'shared-base'));
  permanentlyDelete(fixture.joiner, 'shared');
  await fixture.share(version('mine', 'mine-base'));
  fixture.merge();
}

it('keeps the merge records while a member could still send something from before the merge', async () => {
  await mergedWithContent();
  const held = mergeKeys();
  expect(held).toContain('sync_group_merge');
  await collect();
  // The line trails the coverage by a day, and one member behind holds it back for everyone.
  cover(fromNow(20));
  await collect();
  cover(fromNow(72), { observer: fromNow(1) });
  await collect();
  expect(mergeKeys()).toEqual(held);
});

it('keeps the merge records until the group has what this device last wrote for the merge', async () => {
  await mergedWithContent();
  setRow('sync_group_merge_node:mine', JSON.stringify({ kept: 'copy' }), fromNow(60));
  cover(fromNow(72));
  await collect();
  expect(mergeKeys()).toContain('sync_group_merge');
});

it('drops every merge record once the line passed the merge and what it wrote', async () => {
  await mergedWithContent();
  setRow('sync_group_merge_node:mine', JSON.stringify({ kept: 'copy' }), fromNow(1));
  setRow('sync_group_merge_index:root', 'conflicts', fromNow(1));
  for (let index = 0; index < 2500; index++) setRow(`sync_group_merge_node:bulk-${index}`, '', fromNow(0));
  cover(fromNow(72));
  await collect();
  expect(mergeKeys()).toEqual([]);
  expect(fixture.joiner.sqlite.prepare(
    "SELECT COUNT(*) FROM sync_group_metadata WHERE key = 'sync_group_completed_adoption'").pluck().get()).toBe(1);
});

it('drops records an earlier membership left behind', async () => {
  await mergedWithContent();
  fixture.joiner.sqlite.exec("UPDATE node_version_local_proof_state SET library_epoch = 'overwritten-epoch'");
  cover(fromNow(20));
  await collect();
  expect(mergeKeys()).toEqual([]);
});
