// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import type { DbPort } from '../../lib/core/sync/dbPort.js';
import { readFramedSyncInventoryEntry } from '../../lib/core/sync/framedSyncInventoryRead.js';
import { readFramedSyncObjectStateInventory } from '../../lib/core/sync/framedSyncObjectStateInventory.js';
import { readRequestSyncNodeDetails } from '../../lib/core/sync/requestSyncInventoryExpansion.js';
import { applyConvergentSyncNodesWithDbPort } from '../../lib/core/sync/syncNodeConvergence.js';

import { textBranch, textDevice } from './topicTextState.testSupport.js';

const hosts: ReturnType<typeof textDevice>[] = [];
afterEach(() => { hosts.splice(0).forEach(host => host.sqlite.close()); });

function device() {
  const host = textDevice();
  hosts.push(host);
  const queries: { sql: string; params: unknown[] }[] = [];
  const watch = (db: DbPort): DbPort => ({
    run: (sql, params) => db.run(sql, params),
    transaction: task => db.transaction(tx => task(watch(tx))),
    query: (sql, params) => { queries.push({ sql, params: [...params ?? []] }); return db.query(sql, params); }
  });
  return { ...host, queries, db: watch(host.db), plain: host.db };
}

it('reads the details of many differing nodes in bounded groups with the same result as one by one', async () => {
  const host = device();
  const ids = Array.from({ length: 300 }, (_, index) => `node-${String(index).padStart(3, '0')}`);
  await applyConvergentSyncNodesWithDbPort(host.plain, ids.map((id, index) => {
    const record = textBranch(`version-${index}`, `Body ${index}`);
    return { ...record, object_id: id, snapshot: { ...record.snapshot, id } };
  }));
  const asked = [ids[7]!, 'absent', ...ids.filter((_, index) => index !== 7)];
  const single = [];
  for (const globalId of asked) {
    const entry = await readFramedSyncInventoryEntry(host.plain, { objectType: 'node', globalId });
    if (entry) single.push(entry);
  }

  const details = await readRequestSyncNodeDetails(host.db, asked);
  expect(details).toEqual(single);
  expect(details).toHaveLength(300);
  expect(host.queries).toHaveLength(2);
});

it('continues the state inventory from the last object without loading external document text', async () => {
  const host = device();
  const count = 4100;
  host.sqlite.exec(`WITH RECURSIVE ids(id) AS (VALUES(1) UNION ALL SELECT id + 1 FROM ids WHERE id < ${count})
    INSERT INTO sync_object_state (object_type, object_id, content_hash, updated_at, last_modified_by_host_name,
      sync_dirty, state_seq)
    SELECT 'external_folder', printf('folder-%05d', id), '${'a'.repeat(64)}', 'now', 'desktop', 0, 100000 + id FROM ids`);
  const entries = await readFramedSyncObjectStateInventory(host.db);
  const folders = entries.filter(entry => entry.objectType === 'external_folder').map(entry => entry.globalId);
  expect(folders).toHaveLength(count);
  expect(folders).toEqual([...new Set(folders)].sort());

  expect(host.queries).toHaveLength(2);
  const { sql, params } = host.queries[1]!;
  const plan = host.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as { detail: string }[];
  expect(plan[0]!.detail).toContain('(object_type,object_id)>(?,?)');
  // Text length comes from the record header; any cast or comparison would load every document body.
  const program = host.sqlite.prepare(`EXPLAIN ${sql}`).all(...params) as { opcode: string }[];
  expect(program.filter(step => step.opcode === 'Cast')).toEqual([]);
});
