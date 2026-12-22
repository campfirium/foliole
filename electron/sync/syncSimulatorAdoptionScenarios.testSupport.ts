// Something happens to the group while a joining device has received only part of its library.
import { expect } from 'vitest';

import { compareFramedSyncInventories } from '../../lib/core/sync/framedSyncInventory.js';
import { readFramedSyncOverwriteInventory, readRequestSyncInventorySnapshot }
  from '../../lib/core/sync/framedSyncInventoryRead.js';
import { prepareSyncGroupOverwrite } from '../../lib/core/sync/syncGroupOverwriteProgress.js';
import { openDatabaseConnection } from '../database/connection.js';
import { context } from '../database/requestSyncRestoreRecovery.testSupport.js';
import { deliverBatch } from '../database/syncEdgeLibrary.testSupport.js';
import { captureCurrentSyncGroupForBackupRestore, finishSyncGroupBackupRestore } from '../database/syncGroupBackupRestore.js';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { adoptionOf, exchangeMemberState, onDevice } from './syncSimulatorMembers.testSupport.js';
import { join, leave, membershipProblems, remove } from './syncSimulatorMembership.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { node } from './syncSimulatorScenarios.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

type Devices = [SimDevice, SimDevice, SimDevice, SimDevice];

/** In the group's library until a backup from before it is restored. */
const ONLY_LATER = 'sim-i2';
const has = (device: SimDevice, nodeId: string) =>
  Boolean(device.peer.sqlite.prepare('SELECT 1 FROM nodes WHERE id = ?').get(nodeId));

/** `joiner` cleared its library and received everything but one topic when the connection dropped. */
async function receiveMost(world: SimWorld, joiner: SimDevice, provider: SimDevice) {
  const { responderState } = await exchangeMemberState(joiner, provider);
  const overwriteId = adoptionOf(joiner)!.libraryEpoch;
  const progress = { groupId: 'group', overwriteId, providerDeviceId: provider.peer.deviceId,
    providerLibraryEpoch: responderState.library_epoch, receiverDeviceId: joiner.peer.deviceId, receiverLibraryEpoch: overwriteId };
  world.discardOnlyCopies(joiner);
  await prepareSyncGroupOverwrite(joiner.peer.db, progress);
  const local = await readFramedSyncOverwriteInventory(joiner.peer.db, context(progress));
  const missing = compareFramedSyncInventories({ local, remote: await readRequestSyncInventorySnapshot(provider.peer.db) })
    .filter(entry => entry.direction === 'remote_to_local' && entry.objectType === 'node' && entry.globalId !== 'sim-t1');
  // The inventory names no parents here, so whatever arrived before its folder is sent again.
  for (let waiting = missing; waiting.length;) {
    const results = await deliverBatch(provider.peer, joiner.peer, waiting, responderState);
    const refused = waiting.filter((_, index) => results[index]?.error);
    expect(refused.length, results.map(result => result.error).join()).toBeLessThan(waiting.length);
    waiting = refused;
  }
  expect(has(joiner, ONLY_LATER)).toBe(true);
  expect(has(joiner, 'sim-t1')).toBe(false);
}

/** `device` goes back to a backup from before `ONLY_LATER` existed and has the group follow. */
async function restoreBackup(world: SimWorld, device: SimDevice) {
  const at = world.at(device);
  world.log(device, 'restore a backup');
  await onDevice(device, () => {
    const { driver } = openDatabaseConnection();
    const snapshot = captureCurrentSyncGroupForBackupRestore(driver);
    for (const [table, column] of [['node_sync_version_parents', 'version_id'], ['node_sync_versions', 'version_id']] as const) {
      driver.execute(`DELETE FROM ${table} WHERE ${column} IN (SELECT version_id FROM node_sync_versions WHERE object_id = ?)`,
        [ONLY_LATER]);
    }
    driver.execute('DELETE FROM nodes WHERE id = ?', [ONLY_LATER]);
    driver.execute('DELETE FROM sync_object_state WHERE object_id = ?', [ONLY_LATER]);
    finishSyncGroupBackupRestore(driver, snapshot, at);
  });
}

/** Everyone, the joined device included, ends on the restored library and keeps syncing. */
async function expectRestoredEverywhere(world: SimWorld, joiner: SimDevice) {
  await settleAll(world, true);
  await actionsFor(joiner).edit(node(joiner, 'sim-t2'), 'Edited after receiving', world.at(joiner));
  await settleAll(world, true);
  expect([...brokenInvariants(world), ...membershipProblems(world)]).toEqual([]);
  for (const device of world.members) {
    expect(has(device, ONLY_LATER), `${device.id} went back with the group`).toBe(false);
    expect(node(device, 'sim-t2').content, device.id).toBe('Edited after receiving');
  }
}

export async function providerRestoresABackupMidway(world: SimWorld, joining: 'computer' | 'phone') {
  const [source, target, , pocket] = world.devices as Devices;
  const joiner = joining === 'computer' ? target : pocket;
  if (joining === 'computer') await leave(world, target);
  await join(world, joiner, source, 'use-group');
  await receiveMost(world, joiner, source);
  await restoreBackup(world, source);
  await expectRestoredEverywhere(world, joiner);
}

/** The provider is gone for good, so the phone goes on with the group's other computer. */
export async function providerGoesMidway(world: SimWorld, how: 'leaves' | 'is removed') {
  const [source, target, , pocket] = world.devices as Devices;
  await join(world, pocket, target, 'use-group');
  await receiveMost(world, pocket, target);
  if (how === 'leaves') await leave(world, target);
  else await remove(world, source, target);
  await settleAll(world, true);
  await actionsFor(pocket).edit(node(pocket, 'sim-t2'), 'Edited after receiving', world.at(pocket));
  await settleAll(world, true);
  expect([...brokenInvariants(world), ...membershipProblems(world)]).toEqual([]);
  expect(node(source, 'sim-t2').content).toBe('Edited after receiving');
  expect(has(pocket, 'sim-t1')).toBe(true);
}

/** The joining phone hears of another computer's restore before its provider does. */
export async function restoreTheProviderHasNotHeardOf(world: SimWorld) {
  const [source, target, , pocket] = world.devices as Devices;
  await join(world, pocket, source, 'use-group');
  await receiveMost(world, pocket, source);
  await restoreBackup(world, target);
  await exchangeMemberState(target, pocket);
  await simRound(world, pocket, source);
  expect(adoptionOf(pocket)).toBeNull();
  await expectRestoredEverywhere(world, pocket);
}

/** The only other computer leaves while this one receives from it, so the phone supplies the rest. */
export async function onlyAPhoneIsLeftMidway(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  await leave(world, target);
  await join(world, target, source, 'use-group');
  await receiveMost(world, target, source);
  await leave(world, source);
  await settleAll(world, true);
  expect(adoptionOf(target)).toBeNull();
  expect([...brokenInvariants(world), ...membershipProblems(world)]).toEqual([]);
  expect(node(target, 'sim-t1').content).toBe(node(phone, 'sim-t1').content);
}
