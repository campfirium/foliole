// A computer publishes a restore and is gone before everyone received it: whoever still waits merges instead.
import { expect } from 'vitest';

import { readFramedSyncOverwriteInventory, readRequestSyncInventorySnapshot }
  from '../../lib/core/sync/framedSyncInventoryRead.js';
import { prepareSyncGroupOverwrite } from '../../lib/core/sync/syncGroupOverwriteProgress.js';
import { context } from '../database/requestSyncRestoreRecovery.testSupport.js';
import { deliverBatch } from '../database/syncEdgeLibrary.testSupport.js';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { exchangeMemberState, pendingRestoreOf } from './syncSimulatorMembers.testSupport.js';
import { join, leave, membershipProblems, remove } from './syncSimulatorMembership.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { node } from './syncSimulatorScenarios.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

type Devices = [SimDevice, SimDevice, SimDevice, SimDevice];

/** The library's own nodes; a computer and a phone keep different special ones. */
const nodeIds = (device: SimDevice) => device.peer.sqlite
  .prepare(`SELECT id FROM nodes WHERE id NOT LIKE 'special-%'`).pluck().all() as string[];

/** `target` replaced the group's data; the phone received it and the first computer only heard of it. */
async function restoreHeardButNotReceived(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  await leave(world, target);
  await join(world, target, source, 'overwrite');
  await simRound(world, target, phone);
  await simRound(world, phone, source);
  expect(pendingRestoreOf(source)?.source).toBe(target.peer.deviceId);
  return { source, target, phone };
}

/** The group is whole again and nothing any of them still held is lost. */
async function expectMerged(world: SimWorld, held: readonly string[]) {
  await settleAll(world, true);
  const [source] = world.devices as Devices;
  await actionsFor(source).edit(node(source, 'sim-t1'), 'Edited after giving up the restore', world.at(source));
  await settleAll(world, true);
  expect([...brokenInvariants(world), ...membershipProblems(world)]).toEqual([]);
  for (const device of world.members) {
    expect(node(device, 'sim-t1').content, device.id).toBe('Edited after giving up the restore');
    expect(nodeIds(device), device.id).toEqual(expect.arrayContaining([...held]));
  }
}

export async function removingARestoringComputerMergesInstead(world: SimWorld) {
  const { source, target, phone } = await restoreHeardButNotReceived(world);
  const held = [...nodeIds(source), ...nodeIds(phone)];
  // The removal still has to read as following the restore.
  source.skewMs = -15 * 60_000;
  await remove(world, source, target);
  source.skewMs = 0;
  await expectMerged(world, held);
}

/** The phone only hears of the restore from the computer that received it, and learns of the removal from it too. */
export async function phoneWaitingForARemovedComputerMergesInstead(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  await leave(world, target);
  await join(world, target, source, 'overwrite');
  await simRound(world, source, target);
  await simRound(world, phone, source);
  expect(pendingRestoreOf(phone)?.source).toBe(target.peer.deviceId);
  const held = [...nodeIds(source), ...nodeIds(phone)];
  await remove(world, source, target);
  await expectMerged(world, held);
}

export async function restoringComputerThatLeavesIsNotWaitedFor(world: SimWorld) {
  const { source, target, phone } = await restoreHeardButNotReceived(world);
  const held = [...nodeIds(source), ...nodeIds(phone)];
  await leave(world, target);
  await expectMerged(world, held);
}

/** The first computer had already cleared its library and received only part of the restore. */
export async function halfReceivedRestoreOfARemovedComputerIsFilledIn(world: SimWorld) {
  const { source, target, phone } = await restoreHeardButNotReceived(world);
  const held = nodeIds(phone);
  const members = await exchangeMemberState(source, target);
  const progress = { groupId: 'group', overwriteId: members.restoreFromPeer!, providerDeviceId: target.peer.deviceId,
    providerLibraryEpoch: members.responderState.library_epoch, receiverDeviceId: source.peer.deviceId,
    receiverLibraryEpoch: members.restoreFromPeer! };
  world.discardOnlyCopies(source);
  await prepareSyncGroupOverwrite(source.peer.db, progress);
  const local = await readFramedSyncOverwriteInventory(source.peer.db, context(progress));
  const remote = await readRequestSyncInventorySnapshot(target.peer.db);
  const missing = remote.filter(entry => !local.some(own => own.globalId === entry.globalId))
    .map(entry => ({ ...entry, direction: 'remote_to_local' as const }));
  await deliverBatch(target.peer, source.peer, missing.slice(0, 2) as never, members.responderState);
  expect(nodeIds(source).length).toBeLessThan(held.length);
  await remove(world, source, target);
  await expectMerged(world, held);
}
