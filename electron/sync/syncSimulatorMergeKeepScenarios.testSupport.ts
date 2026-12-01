// What a merge has to keep, in sequences random seeds rarely line up. Each ends in the "only adds" check.
import { expect } from 'vitest';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { join, leave } from './syncSimulatorMembership.testSupport.js';
import { mergeAndCheck } from './syncSimulatorMergeCheck.testSupport.js';
import { settleAll } from './syncSimulatorRounds.testSupport.js';
import { node } from './syncSimulatorScenarios.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

const devices = (world: SimWorld) => world.devices as [SimDevice, SimDevice, SimDevice, SimDevice];

async function edit(world: SimWorld, device: SimDevice, nodeId: string, padding = '') {
  const marker = `«e${world.next()}»`;
  const current = node(device, nodeId);
  const at = world.at(device);
  world.log(device, `edit ${nodeId} ${marker}`);
  await actionsFor(device).edit(current, `${current.content}\n${marker}${padding}`, at);
  return marker;
}

async function trash(world: SimWorld, device: SimDevice, ...nodeIds: string[]) {
  const at = world.at(device);
  world.log(device, `trash ${nodeIds.join(' ')}`);
  await actionsFor(device).trash(nodeIds, at);
}

async function purge(world: SimWorld, device: SimDevice, nodeId: string) {
  await trash(world, device, nodeId);
  world.at(device);
  world.log(device, `delete permanently ${nodeId}`);
  await actionsFor(device).purge([nodeId]);
}

async function create(world: SimWorld, device: SimDevice, nodeId: string, parentNodeId: string) {
  const marker = `«e${world.next()}»`;
  const at = world.at(device);
  world.log(device, `create ${nodeId} under ${parentNodeId}`);
  await actionsFor(device).create({ nodeId, parentNodeId, kind: 'topic', title: nodeId, content: marker,
    reveal: null, at });
}

async function expectOnlyAdds(world: SimWorld, joiner: SimDevice, provider: SimDevice) {
  const { held, problems } = await mergeAndCheck(world, joiner, provider);
  expect(held.length, 'something was there to keep').toBeGreaterThan(0);
  expect(problems).toEqual([]);
}

export async function trashOnOneSideKeepsLiveContent(world: SimWorld) {
  const [source, target] = devices(world);
  await leave(world, target);
  await trash(world, source, 'sim-t1');
  await trash(world, target, 'sim-t2');
  await edit(world, source, 'sim-t2');
  // What the merging computer deleted permanently is the group's to keep.
  await purge(world, target, 'sim-i1');
  await settleAll(world);
  await expectOnlyAdds(world, target, source);
  for (const device of [source, target]) {
    expect([node(device, 'sim-t1').deleted_at, node(device, 'sim-t2').deleted_at]).toEqual([null, null]);
    expect(node(device, 'sim-i1')).toBeDefined();
  }
}

/** The longer body wins a conflict, so each side loses one of the two topics. */
async function losingBodiesOfTrashedResults(world: SimWorld, joiner: SimDevice) {
  const [source] = devices(world);
  const padding = ' and more words'.repeat(4);
  await leave(world, joiner);
  await edit(world, joiner, 'sim-t1', padding);
  await edit(world, source, 'sim-t1');
  await edit(world, joiner, 'sim-t2');
  await edit(world, source, 'sim-t2', padding);
  await trash(world, source, 'sim-t1', 'sim-t2');
  await settleAll(world);
  await expectOnlyAdds(world, joiner, source);
}

export const computerKeepsTheLosingBodyOfATrashedResult = (world: SimWorld) =>
  losingBodiesOfTrashedResults(world, devices(world)[1]);
export const phoneKeepsTheLosingBodyOfATrashedResult = (world: SimWorld) =>
  losingBodiesOfTrashedResults(world, devices(world)[2]);

async function pendingBodyFollowsTheCopy(world: SimWorld, joiner: SimDevice) {
  const [source] = devices(world);
  await edit(world, source, 'sim-t3');
  await edit(world, joiner, 'sim-t3', ' and more words');
  await settleAll(world, true);
  expect(joiner.peer.sqlite.prepare(`SELECT COUNT(*) FROM node_text_alternatives
    WHERE node_id = 'sim-t3' AND status = 'available'`).pluck().get(), 'a body waits for a choice').toBe(1);
  await leave(world, joiner);
  await purge(world, source, 'sim-t3');
  await settleAll(world);
  await expectOnlyAdds(world, joiner, source);
}

export const computerCopyKeepsItsPendingBody = (world: SimWorld) =>
  pendingBodyFollowsTheCopy(world, devices(world)[1]);
export const phoneCopyKeepsItsPendingBody = (world: SimWorld) =>
  pendingBodyFollowsTheCopy(world, devices(world)[2]);

/** A restore the group applied before this phone merged is settled for it, not waited for. */
export async function mergeAfterAnEarlierOverwriteKeepsOwnContent(world: SimWorld) {
  const [source, target, observer] = devices(world);
  await leave(world, observer);
  await create(world, observer, 'sim-apart', 'sim-f1');
  await leave(world, target);
  await join(world, target, source, 'overwrite');
  await settleAll(world);
  await expectOnlyAdds(world, observer, source);
  expect(node(source, 'sim-apart')).toBeDefined();
}

/**
 * Recorded as it behaves today: the merging computer trashed a folder apart while the group still showed notes in
 * it that this computer never had, or had since permanently deleted. They end up inside the trashed folder on every
 * member. The check itself leaves them out of its snapshot, so this looks at the group directly.
 */
export async function noteInAFolderTrashedApartStaysHidden(world: SimWorld) {
  const [source, target] = devices(world);
  await leave(world, target);
  await create(world, source, 'sim-apart', 'sim-f3');
  await trash(world, target, 'sim-f3', 'sim-i2');
  world.at(target);
  await actionsFor(target).purge(['sim-i2']);
  await settleAll(world);
  await expectOnlyAdds(world, target, source);
  for (const device of [source, target]) {
    expect(node(device, 'sim-f3').deleted_at).not.toBeNull();
    for (const id of ['sim-apart', 'sim-i2']) {
      expect(node(device, id)).toMatchObject({ parent_id: 'sim-f3', deleted_at: null });
    }
  }
}

/**
 * Recorded as it behaves today: the group edited an item that the merging computer had trashed with its folder. The
 * conflict keeps the item out of Trash by itself, so nothing restores its folder and the item stays out of sight.
 */
export async function itemEditedInAFolderTrashedApartStaysHidden(world: SimWorld) {
  const [source, target] = devices(world);
  await leave(world, target);
  await trash(world, target, 'sim-f2', 'sim-t3', 'sim-i1');
  const marker = await edit(world, source, 'sim-i1');
  await settleAll(world);
  await expectOnlyAdds(world, target, source);
  for (const device of [source, target]) {
    expect(node(device, 'sim-f2').deleted_at).not.toBeNull();
    expect(node(device, 'sim-i1')).toMatchObject({ parent_id: 'sim-f2', deleted_at: null });
    expect(node(device, 'sim-i1').content).toContain(marker);
  }
}
