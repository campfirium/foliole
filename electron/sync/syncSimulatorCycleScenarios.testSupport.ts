// Moves made on different devices that together form a parent cycle: the earliest one is undone everywhere.
import { expect } from 'vitest';

import { INBOX_NODE_ID } from '../../lib/core/database/specialNodeIds.js';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { pairs, settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { type SimDevice, simNodes, type SimWorld } from './syncSimulatorWorld.testSupport.js';

const node = (device: SimDevice, nodeId: string) => simNodes(device).find(entry => entry.id === nodeId)!;

async function move(world: SimWorld, device: SimDevice, nodeId: string, parentId: string) {
  const at = world.at(device);
  await actionsFor(device).move(node(device, nodeId), parentId, at);
}

function expectParents(world: SimWorld, expected: Record<string, string>) {
  for (const device of world.members) {
    for (const [nodeId, parentId] of Object.entries(expected)) {
      expect(node(device, nodeId).parent_id, `${device.id} ${nodeId}`).toBe(parentId);
    }
  }
}

const versions = (world: SimWorld, nodeId: string) => new Set(world.members.map(device => node(device, nodeId).current_version_id));

/** Two computers move two folders into each other; the later move stays, even renamed since. */
export async function foldersMovedIntoEachOther(world: SimWorld) {
  const [source, target] = world.devices as [SimDevice, SimDevice];
  await move(world, source, 'sim-f1', 'sim-f2');
  await move(world, target, 'sim-f2', 'sim-f1');
  const at = world.at(source);
  await actionsFor(source).edit(node(source, 'sim-f1'), 'Edited after the move', at);
  await settleAll(world, true);
  expectParents(world, { 'sim-f1': 'sim-root', 'sim-f2': 'sim-f1' });
  expect(versions(world, 'sim-f1').size).toBe(1);
  for (const device of world.members) expect(node(device, 'sim-f1').content, device.id).toBe('Edited after the move');
}

/** The phone makes the earlier move and meets both computers before they meet each other. */
export async function phoneAndComputerMoveIntoEachOther(world: SimWorld) {
  const [source, target, phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  await move(world, phone, 'sim-f2', 'sim-f1');
  await move(world, source, 'sim-f1', 'sim-f2');
  world.at(phone);
  await simRound(world, target, phone);
  await simRound(world, source, phone);
  await settleAll(world, true);
  expectParents(world, { 'sim-f1': 'sim-f2', 'sim-f2': 'sim-root' });
  expect(versions(world, 'sim-f2').size).toBe(1);
}

/** Three folders, each move made on another device and delivered in the reverse order. */
export async function threeFoldersMovedInACycle(world: SimWorld) {
  const [source, target, phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  await move(world, source, 'sim-f1', 'sim-f2');
  await move(world, target, 'sim-f2', 'sim-f3');
  await move(world, phone, 'sim-f3', 'sim-f1');
  for (const [left, right] of [...pairs(world.devices)].reverse()) {
    world.at(left);
    await simRound(world, left, right);
  }
  await settleAll(world, true);
  expectParents(world, { 'sim-f1': 'sim-root', 'sim-f2': 'sim-f3', 'sim-f3': 'sim-f1' });
}

/** The folder the undone move came from has gone to Trash, so the moved folder lands in Inbox. */
export async function cycleAfterThePreviousFolderWasTrashed(world: SimWorld) {
  const [source, target] = world.devices as [SimDevice, SimDevice];
  await move(world, source, 'sim-f1', 'sim-f3');
  await settleAll(world, true);
  await move(world, source, 'sim-f1', 'sim-f2');
  const at = world.at(source);
  await actionsFor(source).trash(['sim-f3', 'sim-i2'], at);
  await move(world, target, 'sim-f2', 'sim-f1');
  await settleAll(world, true);
  expectParents(world, { 'sim-f1': INBOX_NODE_ID, 'sim-f2': 'sim-f1' });
}
