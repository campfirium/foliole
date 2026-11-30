// Fixed sequences for combinations random seeds practically never produce. Each states what must hold.
import { expect } from 'vitest';

import { INBOX_NODE_ID } from '../../lib/core/database/specialNodeIds.js';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { sameReading } from './syncSimulatorReadingOps.testSupport.js';
import { pairs, settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { type SimDevice, simNodes, type SimWorld, storedReading } from './syncSimulatorWorld.testSupport.js';

const MINUTE = 60_000;

export const node = (device: SimDevice, nodeId: string) => simNodes(device).find(entry => entry.id === nodeId)!;

const read = (state: string, at: string) => ({ intervalDurationMs: 86_400_000, intervalGrowthFactor: 1.3,
  lastHandledAt: at, nextAt: at, priority: 3, readingPosition: 0, repetitionCount: 2, state });

/** A computer with a slow clock undoes a dismissal while the phone, not having seen it, forgets the reading. */
export async function slowClockUndoAgainstDeletion(world: SimWorld) {
  const [source, target, phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  world.wait(60 * MINUTE);
  target.skewMs = -10 * MINUTE;
  phone.skewMs = -5 * MINUTE;
  const before = storedReading(source, 'sim-t1')!;
  let at = world.at(source);
  await actionsFor(source).saveReading('sim-t1', read('dismissed', at), at);
  await simRound(source, target);
  at = world.at(target);
  await actionsFor(target).saveReading('sim-t1', before, at, true);
  at = world.at(phone);
  await actionsFor(phone).saveReading('sim-t1', null, at);
  await simRound(target, phone);
  await settleAll(world, true);
  for (const device of world.devices) expect(sameReading(storedReading(device, 'sim-t1'), before), device.id).toBe(true);
}

/** One record every receiver refuses must not keep the rest of its batch from arriving. */
export async function refusedRecordBesideGoodOnes(world: SimWorld) {
  const [source] = world.devices;
  let at = world.at(source!);
  await actionsFor(source!).saveReading('sim-t1', read('not-a-state', at), at);
  at = world.at(source!);
  await actionsFor(source!).edit(node(source!, 'sim-t3'), 'Edited beside a refused record', at);
  const failures = [];
  for (const [left, right] of pairs(world.devices)) failures.push(...await simRound(left, right));
  expect(new Set(failures.map(failure => failure.nodeId))).toEqual(new Set(['sim-t1']));
  for (const device of world.devices) {
    expect(node(device, 'sim-t3').content, device.id).toBe('Edited beside a refused record');
  }
}

/** Known defect: folders moved into each other on two devices never converge. */
export async function foldersMovedIntoEachOther(world: SimWorld) {
  const [source, target] = world.devices as [SimDevice, SimDevice];
  let at = world.at(source);
  await actionsFor(source).move(node(source, 'sim-f1'), 'sim-f2', at);
  at = world.at(target);
  await actionsFor(target).move(node(target, 'sim-f2'), 'sim-f1', at);
  await expect(settleAll(world, true)).rejects.toThrow('framed_sync_node_parent_cycle');
}

/** A note the phone moved into a folder a computer permanently deleted lands in Inbox and keeps syncing. */
export async function movedIntoPermanentlyDeletedFolder(world: SimWorld) {
  const [source, target, phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  let at = world.at(target);
  const subtree = ['sim-f1', 'sim-t1', 'sim-t2'];
  await actionsFor(target).trash(subtree, at);
  world.at(target);
  await actionsFor(target).purge(subtree);
  at = world.at(phone);
  await actionsFor(phone).move(node(phone, 'sim-i2'), 'sim-f1', at);
  await settleAll(world, true);
  for (const device of world.devices) expect(node(device, 'sim-i2').parent_id, device.id).toBe(INBOX_NODE_ID);
  at = world.at(source);
  await actionsFor(source).edit(node(source, 'sim-i2'), 'Edited after the folder was deleted', at);
  await settleAll(world, true);
  for (const device of world.devices) {
    expect(node(device, 'sim-i2').content, device.id).toBe('Edited after the folder was deleted');
  }
}
