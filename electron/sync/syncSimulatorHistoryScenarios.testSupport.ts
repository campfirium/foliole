// Collection reached on purpose: random seeds rarely let enough time pass with the right things to reclaim.
import { expect } from 'vitest';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { collectHistory, historyOf, settleAndCollect } from './syncSimulatorHistory.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { join, leave, remove } from './syncSimulatorMembership.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { isMember, type SimDevice, simNodes, type SimWorld } from './syncSimulatorWorld.testSupport.js';

const DAY = 24 * 60 * 60_000;

const devicesOf = (world: SimWorld) => world.devices as [SimDevice, SimDevice, SimDevice, SimDevice];
const find = (device: SimDevice, nodeId: string) => simNodes(device).find(node => node.id === nodeId);

async function edit(world: SimWorld, device: SimDevice, nodeId: string) {
  const node = find(device, nodeId)!;
  const marker = `«e${world.next()}»`;
  await actionsFor(device).edit(node, `${node.content}\n${marker}`, world.at(device));
  world.record(device, { nodeId, kind: 'content', marker, versionId: find(device, nodeId)!.current_version_id! });
}

async function deletePermanently(world: SimWorld, device: SimDevice, nodeId: string) {
  await actionsFor(device).trash([nodeId], world.at(device));
  world.record(device, { nodeId, kind: 'structure' });
  world.at(device);
  await actionsFor(device).purge([nodeId]);
  world.record(device, { nodeId, kind: 'purge' });
}

async function review(world: SimWorld, device: SimDevice, nodeId: string) {
  const opId = world.random.uuid();
  await actionsFor(device).review(nodeId, opId, 3, world.at(device));
  world.reviews.push({ opId, nodeId, write: world.record(device, { nodeId, kind: 'review' }) });
}

/** Days go by while every member keeps syncing, so the group line passes what was done before. */
async function daysPass(world: SimWorld) {
  world.wait(3 * DAY);
  await settleAll(world, true);
  await settleAll(world, true);
  for (const device of world.members) await collectHistory(world, device);
}

async function removeFromGroup(world: SimWorld, source: SimDevice, device: SimDevice) {
  await remove(world, source, device);
  await simRound(world, source, device);
  expect(isMember(device), `${device.id} heard it was removed`).toBe(false);
}

async function expectClean(world: SimWorld) {
  expect(await settleAndCollect(world)).toEqual([]);
  expect(brokenInvariants(world)).toEqual([]);
}

export async function collectedDeletionsStayDeleted(world: SimWorld) {
  const [source, , , pocket] = devicesOf(world);
  for (let round = 0; round < 3; round++) {
    await edit(world, source, 'sim-t1');
    await edit(world, source, 'sim-t2');
  }
  await review(world, source, 'sim-i1');
  await settleAll(world, true);
  await daysPass(world);
  expect(historyOf(world).totals.versions).toBeGreaterThan(0);
  // The deleted notes have a reading position, a review and history that is already collected.
  await deletePermanently(world, source, 'sim-t2');
  await deletePermanently(world, source, 'sim-i1');
  await settleAll(world, true);
  await join(world, pocket, source, 'merge');
  await settleAll(world, true);
  await expectClean(world);
  expect(historyOf(world).totals.tombstones).toBeGreaterThan(0);
}

export async function deviceMergesBackAfterTheGroupCollected(world: SimWorld) {
  const [source, target, , pocket] = devicesOf(world);
  await edit(world, target, 'sim-t1');
  await settleAll(world, true);
  await daysPass(world);
  // Gone for good: the group no longer waits for it, so it forgets what it deletes from now on.
  await removeFromGroup(world, source, target);
  await edit(world, source, 'sim-t1');
  await edit(world, source, 'sim-t1');
  await deletePermanently(world, source, 'sim-t3');
  await settleAll(world, true);
  await daysPass(world);
  expect(historyOf(world).totals.tombstones).toBeGreaterThan(0);
  await join(world, target, source, 'merge');
  await settleAll(world, true);
  // A merge only adds, and nothing tells the group this note was ever deleted.
  expect(find(source, 'sim-t3')).toBeDefined();
  // A new device receives what is left after the collections.
  await join(world, pocket, source, 'merge');
  await settleAll(world, true);
  await expectClean(world);
}

export async function mergeRecordsAreCollected(world: SimWorld) {
  const [source, target] = devicesOf(world);
  await removeFromGroup(world, source, target);
  await edit(world, target, 'sim-t1');
  await edit(world, source, 'sim-t1');
  await join(world, target, source, 'merge');
  await settleAll(world, true);
  await expectClean(world);
  expect(historyOf(world).totals.merge).toBeGreaterThan(0);
}

/** A phone permanently deletes what was trashed days ago and collects before it has passed the deletion on. */
export async function phonePurgeOfOldTrashReachesEveryDevice(world: SimWorld) {
  const [source, , phone] = devicesOf(world);
  await actionsFor(source).trash(['sim-t2'], world.at(source));
  world.record(source, { nodeId: 'sim-t2', kind: 'structure' });
  await daysPass(world);
  world.at(phone);
  await actionsFor(phone).purge(['sim-t2']);
  world.record(phone, { nodeId: 'sim-t2', kind: 'purge' });
  await collectHistory(world, phone);
  await simRound(world, phone, source);
  expect(find(source, 'sim-t2')).toBeUndefined();
  await expectClean(world);
  for (const device of world.members) expect(find(device, 'sim-t2'), device.id).toBeUndefined();
}

/**
 * A member permanently deletes a note while away, passes that on to one device only and is out of the group before
 * anyone else hears of it. The others synced with each other after the deletion, but not since it arrived.
 */
export async function deletionOutlivesTheMemberThatMadeIt(world: SimWorld, { goneIs, how }:
  { goneIs: 'computer' | 'phone'; how: 'leaves' | 'is removed' }) {
  const [source, computer, phone] = devicesOf(world);
  const [gone, unaware] = goneIs === 'computer' ? [computer, phone] : [phone, computer];
  await settleAll(world, true);
  world.wait(DAY);
  await deletePermanently(world, gone, 'sim-t2');
  world.wait(3 * DAY);
  world.at(source);
  await simRound(world, source, unaware);
  world.wait(60_000);
  await simRound(world, gone, source);
  expect(find(source, 'sim-t2')).toBeUndefined();
  expect(find(unaware, 'sim-t2')).toBeDefined();
  world.wait(60_000);
  if (how === 'leaves') await leave(world, gone);
  else await remove(world, source, gone);
  world.wait(60_000);
  world.at(source);
  await simRound(world, source, unaware);
  for (const device of [source, unaware]) expect(find(device, 'sim-t2'), device.id).toBeUndefined();
  if (how === 'is removed') await simRound(world, source, gone);
  await expectClean(world);
  expect(historyOf(world).totals.tombstones).toBeGreaterThan(0);
}
