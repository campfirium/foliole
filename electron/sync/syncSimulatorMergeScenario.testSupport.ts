// A computer that works apart and then merges back in: joining only adds, so what it removed meanwhile stays
// with the group.
import { expect } from 'vitest';

import { recordImportSourceDeletionSync } from '../../lib/core/database/importPipelineRecords.js';
import { computeSyncContentHash } from '../../lib/core/database/syncState.js';
import { readFramedSyncObjectPayload } from '../../lib/core/sync/framedSyncObjectStatePayload.js';
import { openDatabaseConnection } from '../database/connection.js';

import { asDesktop } from './syncDesktopSwitch.testSupport.js';
import { join, remove } from './syncSimulatorMembership.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

const ID = 'sim-source:Book.md';

async function addImportSource(device: SimDevice, at: string) {
  const { peer } = device;
  peer.sqlite.prepare(`INSERT INTO import_sources (source_fingerprint, provider, source_kind, source_name,
    source_locator, first_imported_at, last_imported_at, last_content_fingerprint, latest_node_id)
    VALUES (?, 'manual', 'markdown', 'Book.md', '/Book.md', ?, ?, 'body', 'sim-t1')`).run(ID, at, at);
  const payload = await readFramedSyncObjectPayload(peer.db, { objectType: 'import_source', globalId: ID });
  peer.sqlite.prepare(`INSERT INTO sync_object_state (object_type, object_id, state_seq, content_hash,
    last_modified_by_host_name, updated_at, sync_dirty) VALUES ('import_source', ?, 99, ?, ?, ?, 1)`)
    .run(ID, computeSyncContentHash('import_source', JSON.parse(payload!)), device.id, at);
}

const hasImportSource = (device: SimDevice) => device.peer.sqlite
  .prepare('SELECT COUNT(*) FROM import_sources WHERE source_fingerprint = ?').pluck().get(ID) === 1;

export async function sourceRemovedBeforeMergingBack(world: SimWorld) {
  const [source, target] = world.devices as [SimDevice, SimDevice];
  await addImportSource(source, world.at(source));
  await settleAll(world, true);
  expect(hasImportSource(target)).toBe(true);
  // The second computer is on its own from here: it drops the record, then merges its library back in.
  const removedAt = world.at(target);
  await remove(world, source, target);
  await simRound(world, source, target);
  await asDesktop(target.peer, () => {
    const { driver, sqlite } = openDatabaseConnection();
    sqlite.prepare('DELETE FROM import_sources WHERE source_fingerprint = ?').run(ID);
    recordImportSourceDeletionSync(driver, ID, removedAt);
  });
  await join(world, target, source, 'merge');
  await settleAll(world, true);
  expect(hasImportSource(source), 'the group keeps its record').toBe(true);
  expect(hasImportSource(target), 'the merged computer takes it back').toBe(true);
}
