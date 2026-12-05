// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { readDiveTarget } from '../../lib/core/database/diveTargets.js';
import { restoreNodes, softDeleteNodes } from '../../lib/core/database/nodeMutations.js';
import { initializeWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';
import { clearRestoreWorkspaceSettings } from '../../lib/core/sync/syncGroupRestoreSettings.js';

import { createDive } from './diveRepository.js';
import { loadDiveTarget, saveDiveTarget } from './diveTargetSettings.js';
import { flushNodeSyncVersionWithDriver } from './nodeSyncVersionFromDriver.js';
import { closeLibraries, createPeer, joinPeers, startLibraries, type Peer } from './syncLibrary.testSupport.js';
import { syncRequestLibrary } from './syncRequestLibrary.testSupport.js';

const library = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('./connection.js', async importOriginal => ({
  ...await importOriginal<typeof import('./connection.js')>(),
  openDatabaseConnection: () => library.current
}));

beforeEach(startLibraries);
afterEach(closeLibraries);

function use(peer: Peer) { library.current = { driver: peer.driver, sqlite: peer.db }; }

function flush(peer: Peer, id: string) {
  peer.db.prepare('UPDATE nodes SET sync_dirty = 1 WHERE id = ?').run(id);
  flushNodeSyncVersionWithDriver(peer.driver, id, peer.name, new Date().toISOString());
}

it('keeps a Dive target through trash, restore and sync, and propagates clearing it', async () => {
  const desktop = createPeer('source');
  const receiver = createPeer('target');
  joinPeers(desktop, receiver);
  desktop.db.exec("ATTACH DATABASE ':memory:' AS search");
  initializeWorkspaceSearchSidecar({ sqlite: desktop.db, driver: desktop.driver });
  const dive = createDive(desktop.db, 'Exam', []);
  const target = { targetDate: '2027-01-15', leadDays: 21 };
  use(desktop);
  expect(loadDiveTarget(dive.id)).toBeNull();
  saveDiveTarget(dive.id, target, '2026-12-05T08:00:00.000Z');
  expect(loadDiveTarget(dive.id)).toEqual(target);
  expect(() => saveDiveTarget('missing', target)).toThrow('Dive not found');
  expect(() => saveDiveTarget(dive.id, { targetDate: '2027-13-01', leadDays: 21 })).toThrow();

  softDeleteNodes(desktop.driver, { nodeIds: [dive.id], deletedAt: new Date().toISOString() });
  flush(desktop, dive.id);
  restoreNodes(desktop.driver, { nodeIds: [dive.id] });
  flush(desktop, dive.id);
  expect(loadDiveTarget(dive.id)).toEqual(target);
  await syncRequestLibrary(desktop, receiver);
  expect(readDiveTarget(receiver.driver, dive.id)).toEqual(target);

  saveDiveTarget(dive.id, null, '2026-12-05T09:00:00.000Z');
  await syncRequestLibrary(desktop, receiver);
  expect(readDiveTarget(receiver.driver, dive.id)).toBeNull();

  saveDiveTarget(dive.id, target, '2026-12-05T10:00:00.000Z');
  await clearRestoreWorkspaceSettings(desktop.port, new Set(['settings', 'setting_records', 'sync_object_state']));
  expect(loadDiveTarget(dive.id)).toBeNull();
});
