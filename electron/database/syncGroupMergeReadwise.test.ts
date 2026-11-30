// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  isReadwiseUnconfiguredNotice,
  loadReadwiseJoinNotice
} from '../../lib/core/sync/syncGroupMergeReadwiseTable.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import type { RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { writeSettingRecord } from './settingRecords.js';
import { before, mergeFixture, STARTERS } from './syncGroupMerge.testSupport.js';
import { isAwaitingMergedGroupSettings, markMergedGroupSettingsArrived } from './syncGroupMergeState.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

function write(peer: RestorePeer, key: string, value: unknown, updatedAt: string) {
  const valueJson = JSON.stringify(value);
  writeSettingRecord(createBetterSqlite3Driver(peer.sqlite), { key, valueJson, updatedAt });
  peer.sqlite.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
    .run(key, valueJson, updatedAt);
}

function read(peer: RestorePeer) {
  const rows = peer.sqlite.prepare("SELECT key, value_json FROM setting_records WHERE key LIKE 'readwise_%' ORDER BY key")
    .all() as { key: string; value_json: string }[];
  return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value_json) as unknown]));
}

/** Both sides must hold the same Readwise setup once the rounds settle. */
async function sync(starter: string) {
  await fixture.syncObjects(starter, 'setting');
  expect(read(fixture.joiner)).toEqual(read(fixture.group));
  return read(fixture.group);
}

const relay = { mode: 'relay', version: 1 };
const api = { mode: 'api', version: 1 };

describe.each(STARTERS)('Readwise setup on a merging join, rounds started by the %s', (starter) => {
  it('takes the group setup even when the joining one is newer', async () => {
    write(fixture.group, 'readwise_source_mode', api, before(1));
    write(fixture.group, 'readwise_source_cutover_v2', { status: 'api' }, before(1));
    write(fixture.group, 'readwise_active_host', { host_name: 'group' }, before(1));
    write(fixture.joiner, 'readwise_source_mode', relay, before(5));
    write(fixture.joiner, 'readwise_active_host', { host_name: 'joiner' }, before(5));
    fixture.merge();

    expect(await sync(starter)).toEqual({ readwise_source_mode: api,
      readwise_source_cutover_v2: { status: 'api' }, readwise_active_host: { host_name: 'group' } });
  });

  it('drops a joining setup the group does not have', async () => {
    write(fixture.group, 'readwise_source_mode', relay, before(1));
    write(fixture.joiner, 'readwise_source_mode', api, before(5));
    write(fixture.joiner, 'readwise_source_cutover_v2', { status: 'api' }, before(5));
    write(fixture.joiner, 'readwise_active_host', { host_name: 'joiner' }, before(5));
    fixture.merge();

    expect(fixture.joiner.sqlite.prepare("SELECT key FROM settings WHERE key LIKE 'readwise_%'").pluck().all())
      .toEqual(['readwise_source_mode']);
    expect(await sync(starter)).toEqual({ readwise_source_mode: relay });
  });

  it('keeps the joining setup when the group never set one up', async () => {
    write(fixture.group, 'readwise_source_mode', relay, before(5));
    write(fixture.joiner, 'readwise_source_mode', api, before(1));
    write(fixture.joiner, 'readwise_source_cutover_v2', { status: 'api' }, before(1));
    write(fixture.joiner, 'readwise_active_host', { host_name: 'joiner' }, before(1));
    fixture.merge(true);

    expect(fixture.joiner.sqlite.prepare("SELECT COUNT(*) FROM settings WHERE key LIKE 'readwise_%'").pluck().get())
      .toBe(3);
    expect(await sync(starter)).toEqual({ readwise_source_mode: api,
      readwise_source_cutover_v2: { status: 'api' }, readwise_active_host: { host_name: 'joiner' } });
  });

  it('takes the group mode when neither side has a setup', async () => {
    write(fixture.group, 'readwise_source_mode', relay, before(1));
    write(fixture.joiner, 'readwise_source_mode', api, before(5));
    fixture.merge(true);

    expect(await sync(starter)).toEqual({ readwise_source_mode: relay });
  });

  it('lets the newer setup win without a merge', async () => {
    write(fixture.group, 'readwise_source_mode', api, before(1));
    write(fixture.joiner, 'readwise_source_mode', relay, before(5));

    expect(await sync(starter)).toEqual({ readwise_source_mode: relay });
  });
});

it('reports an unconfigured group only when the approving library holds no setup', async () => {
  write(fixture.group, 'readwise_source_mode', relay, before(1));
  expect(isReadwiseUnconfiguredNotice((await loadReadwiseJoinNotice(fixture.group.db))!)).toBe(true);

  write(fixture.group, 'readwise_active_host', { host_name: 'group' }, before(2));
  expect(await loadReadwiseJoinNotice(fixture.group.db)).toBeNull();
});

describe('Readwise import device after a merging join', () => {
  const awaiting = () => isAwaitingMergedGroupSettings(createBetterSqlite3Driver(fixture.joiner.sqlite), 'group');

  it('waits until the joining device has received the group settings', () => {
    expect(awaiting()).toBe(false);
    fixture.merge();
    expect(awaiting()).toBe(true);

    markMergedGroupSettingsArrived(createBetterSqlite3Driver(fixture.joiner.sqlite), 'group');

    expect(awaiting()).toBe(false);
  });
});
