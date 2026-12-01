// Fixed sequences for settings and lists, where what must win is not visible from the devices agreeing with each other.
import { expect } from 'vitest';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { join, membershipProblems, remove } from './syncSimulatorMembership.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { addToList, readSetting, saveRetention, saveSynonyms, setUpReadwise, synonymDocument }
  from './syncSimulatorStateActions.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

const computers = (world: SimWorld) => world.devices as [SimDevice, SimDevice];

/** The second computer is on its own until it joins again. */
async function setApart(world: SimWorld) {
  const [source, target] = computers(world);
  await settleAll(world, true);
  await remove(world, source, target);
  await simRound(world, source, target);
}

async function mergeBack(world: SimWorld) {
  const [source, target] = computers(world);
  await join(world, target, source, 'merge');
  await settleAll(world, true);
  expect([...brokenInvariants(world), ...membershipProblems(world)]).toEqual([]);
}

const readwiseAccount = (device: SimDevice) =>
  (readSetting(device, 'readwise_remote_source') as { connectionRef: string } | null)?.connectionRef ?? null;

export async function mergeKeepsBothSynonymLists(world: SimWorld) {
  const [source, target] = computers(world);
  await setApart(world);
  await saveSynonyms(source, 'Tome | Volume\n', world.at(source));
  await saveSynonyms(target, 'Atlas | Mapbook\n', world.at(target));
  await mergeBack(world);
  expect(synonymDocument(source)).toBe('Tome | Volume\nAtlas | Mapbook\n');
}

export async function groupReadwiseSetupWinsAMerge(world: SimWorld) {
  const [source, target] = computers(world);
  await setApart(world);
  // Each side connects Readwise on its own; the merging one later, so newer-wins would pick it.
  await setUpReadwise(source, world.at(source));
  await setUpReadwise(target, world.at(target));
  const account = readwiseAccount(source);
  expect(readwiseAccount(target)).not.toBe(account);
  await mergeBack(world);
  for (const device of world.members) expect(readwiseAccount(device), device.id).toBe(account);
}

export async function joiningReadwiseSetupFillsAnEmptyGroup(world: SimWorld) {
  const [, target] = computers(world);
  await setApart(world);
  await setUpReadwise(target, world.at(target));
  const account = readwiseAccount(target);
  await mergeBack(world);
  for (const device of world.members) expect(readwiseAccount(device), device.id).toBe(account);
}

export async function takingTheGroupDataDropsOwnDailyCounts(world: SimWorld) {
  const [source, target] = computers(world);
  await setApart(world);
  const at = world.at(target);
  await actionsFor(target).saveReading('sim-t1', { intervalDurationMs: 86_400_000, intervalGrowthFactor: 1.3,
    lastHandledAt: at, nextAt: at, priority: 3, readingPosition: 0, repetitionCount: 2, state: 'active' }, at, false,
  at.slice(0, 10));
  const counted = (device: SimDevice) => device.peer.sqlite
    .prepare(`SELECT COUNT(*) FROM topic_daily_count_entries WHERE node_id = 'sim-t1'`).pluck().get();
  expect(counted(target)).toBe(1);
  await join(world, target, source, 'use-group');
  await settleAll(world, true);
  for (const device of world.members) expect(counted(device), device.id).toBe(0);
}

export async function diveFollowsTheKeptCopy(world: SimWorld) {
  const [source, target] = computers(world);
  world.at(source);
  await addToList(source, 'dive', 'Dive', ['sim-t1', 'sim-t2']);
  await setApart(world);
  await actionsFor(source).trash(['sim-t1'], world.at(source));
  world.at(source);
  await actionsFor(source).purge(['sim-t1']);
  await mergeBack(world);
  // The deleted note comes back under another id; the Dive must name that one.
  const kept = target.peer.sqlite.prepare(`SELECT id FROM nodes WHERE title = 'sim-t1' AND deleted_at IS NULL`)
    .pluck().get() as string;
  expect(kept).not.toBe('sim-t1');
  const lists = source.peer.sqlite.prepare('SELECT manual_child_order FROM nodes WHERE manual_child_order IS NOT NULL')
    .pluck().all() as string[];
  expect(lists.flatMap(list => JSON.parse(list) as string[])).toContain(kept);
}

/**
 * Known defect: due dates are derived from the review log with the retention a device holds when it recomputes, and
 * are not recomputed when that setting arrives. Invert the last expectation together with the fix.
 */
export async function retentionChangeLeavesDueDatesApart(world: SimWorld) {
  const [source, target] = computers(world);
  await saveRetention(target, 0.8, world.at(target));
  await actionsFor(source).review('sim-i2', 'retention-review', 4, world.at(source));
  await settleAll(world, true);
  const due = (device: SimDevice) => device.peer.sqlite.prepare(`SELECT due FROM node_review WHERE node_id = 'sim-i2'`)
    .pluck().get();
  const reps = (device: SimDevice) => device.peer.sqlite.prepare(`SELECT reps FROM node_review WHERE node_id = 'sim-i2'`)
    .pluck().get();
  expect(reps(target)).toBe(reps(source));
  expect(due(target)).not.toBe(due(source));
}
