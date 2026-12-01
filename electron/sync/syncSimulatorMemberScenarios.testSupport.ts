// Fixed membership sequences. Their order is what matters, so random seeds practically never produce them.
import { expect } from 'vitest';

import { loadSyncGroupLocalExpiry } from '../../lib/core/sync/syncGroupCoverageStore.js';
import { beginSyncGroupLocalAdoption } from '../../lib/core/sync/syncGroupLocalAdoption.js';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { exchangeMemberState, simMember } from './syncSimulatorMembers.testSupport.js';
import { join, leave, membershipProblems, remove } from './syncSimulatorMembership.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { node } from './syncSimulatorScenarios.testSupport.js';
import { isMember, type SimDevice, type SimWorld } from './syncSimulatorWorld.testSupport.js';

type Devices = [SimDevice, SimDevice, SimDevice, SimDevice];

async function edit(world: SimWorld, device: SimDevice, nodeId: string, content: string) {
  const at = world.at(device);
  await actionsFor(device).edit(node(device, nodeId), content, at);
}

async function expectWhole(world: SimWorld, nodeId: string, content: string) {
  await settleAll(world, true);
  expect([...brokenInvariants(world), ...membershipProblems(world)]).toEqual([]);
  for (const device of world.members) expect(node(device, nodeId).content, device.id).toBe(content);
}

/** A phone that replaces the group's data cannot be fetched from, so the computers merge it instead of waiting. */
export async function phoneOverwritesTheGroup(world: SimWorld) {
  const [source, , , pocket] = world.devices as Devices;
  await join(world, pocket, source, 'overwrite');
  await simRound(world, pocket, source);
  await edit(world, source, 'sim-t1', 'Edited after the phone joined');
  await expectWhole(world, 'sim-t1', 'Edited after the phone joined');
}

/** The second computer only hears of the new phone, and of its restore, from the first. */
export async function secondComputerHearsOfThePhoneThroughTheFirst(world: SimWorld) {
  const [source, target, , pocket] = world.devices as Devices;
  await join(world, pocket, source, 'overwrite');
  await simRound(world, pocket, source);
  await simRound(world, target, source);
  expect(target.peer.sqlite.prepare('SELECT COUNT(*) FROM sync_group_restore_events WHERE applied_at IS NULL')
    .pluck().get(), 'the second computer is not waiting for a phone').toBe(0);
  await edit(world, target, 'sim-t2', 'Edited on the second computer');
  await expectWhole(world, 'sim-t2', 'Edited on the second computer');
}

export async function removedComputerMergesBack(world: SimWorld) {
  const [source, target] = world.devices as Devices;
  await remove(world, source, target);
  await simRound(world, source, target);
  expect(isMember(target)).toBe(false);
  await edit(world, target, 'sim-t3', 'Edited while removed');
  await join(world, target, source, 'merge');
  await settleAll(world, true);
  expect(membershipProblems(world)).toEqual([]);
  for (const device of world.members) {
    expect(device.peer.sqlite.prepare(`SELECT COUNT(*) FROM nodes WHERE content = 'Edited while removed'`).pluck().get(),
      `${device.id} has what was written while removed`).toBeGreaterThan(0);
  }
}

/** A member silent past the expiry returns only by replacing its library with the group's, once confirmed. */
export async function expiredPhoneComesBack(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  await edit(world, phone, 'sim-t1', 'Never synced from the silent phone');
  world.wait(100 * 24 * 60 * 60_000);
  world.at(source);
  await simRound(world, source, target);
  await edit(world, source, 'sim-t2', 'Edited while the phone was away');
  await simRound(world, source, target);
  await simRound(world, phone, source);
  expect(node(phone, 'sim-t2').content, 'no ordinary round lets it back').not.toBe('Edited while the phone was away');
  expect(node(source, 'sim-t1').content).not.toBe('Never synced from the silent phone');
  expect(await loadSyncGroupLocalExpiry(phone.peer.db, 'group')).toBe(true);
  // What the confirmation writes (companionExpiredMemberOverwrite.ts), without its network discovery.
  const upstream = simMember(source.id);
  await phone.peer.db.transaction(db => beginSyncGroupLocalAdoption(db, { groupId: 'group', libraryEpoch: 'adoption-back',
    endpointUrl: 'http://source.local', providerDeviceId: upstream.deviceId, providerDeviceName: source.id,
    providerPlatform: upstream.platform }));
  await settleAll(world, true);
  expect(membershipProblems(world)).toEqual([]);
  expect(node(phone, 'sim-t2').content).toBe('Edited while the phone was away');
  for (const device of world.members) {
    expect(node(device, 'sim-t1').content, device.id).not.toBe('Never synced from the silent phone');
  }
}

/** The computers knew the phone's earlier library; its overwrite goes on under the restore it published. */
export async function phoneRejoinsByOverwrite(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  // Both computers learn the phone's library by receiving something from it.
  await edit(world, phone, 'sim-t1', 'Edited on the phone before it left');
  await simRound(world, phone, source);
  await simRound(world, phone, target);
  await leave(world, phone);
  await join(world, phone, source, 'overwrite');
  await simRound(world, phone, source);
  await simRound(world, target, source);
  await edit(world, phone, 'sim-t2', 'Edited after rejoining');
  await expectWhole(world, 'sim-t2', 'Edited after rejoining');
}

/** A second overwrite from a phone whose clock fell back must still supersede its first one. */
export async function phoneRejoinsByOverwriteOnASlowerClock(world: SimWorld) {
  const [source, , phone] = world.devices as Devices;
  await leave(world, phone);
  await join(world, phone, source, 'overwrite');
  // The computer learns this library by receiving something from it.
  await edit(world, phone, 'sim-t1', 'Edited after rejoining once');
  await simRound(world, phone, source);
  await leave(world, phone);
  phone.skewMs = -15 * 60_000;
  await join(world, phone, source, 'overwrite');
  await simRound(world, phone, source);
  await edit(world, phone, 'sim-t2', 'Edited after rejoining twice');
  await expectWhole(world, 'sim-t2', 'Edited after rejoining twice');
}

/** A phone that knows a computer's old library waits while that computer receives the group's, then syncs. */
export async function phoneWaitsForAComputerReceivingTheGroup(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  // The phone learns the computer's library by receiving something from it.
  await edit(world, target, 'sim-t1', 'Edited on the computer before it left');
  await simRound(world, phone, target);
  await leave(world, target);
  await join(world, target, source, 'use-group');
  expect((await exchangeMemberState(phone, target)).ready).toBe(false);
  // Once it has the group's library, its report says where the new library came from and it is let in.
  await edit(world, source, 'sim-t2', 'Edited while the computer was receiving');
  await expectWhole(world, 'sim-t2', 'Edited while the computer was receiving');
}

/**
 * The provider lists the returning computer under its old join date, so a departure a phone passes on looks current.
 * The computer's own newer report undoes it, before the two are ready for ordinary sync.
 */
export async function rejoinByOverwriteOutlivesAnEarlierDeparture(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  await leave(world, target);
  await simRound(world, phone, source);
  await join(world, target, source, 'overwrite');
  await simRound(world, phone, source);
  await settleAll(world, true);
  await edit(world, target, 'sim-t2', 'Edited after rejoining');
  await expectWhole(world, 'sim-t2', 'Edited after rejoining');
}

/** A phone that heard of a removal also hears it was undone, though it is still waiting for the returned computer. */
export async function rejoinByOverwriteAfterARemovalAPhoneStillHolds(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  await remove(world, source, target);
  await simRound(world, source, phone);
  await leave(world, target);
  await join(world, target, source, 'overwrite');
  // The other computer hears of the restore and waits for it, so it is not ready when the phone meets it.
  await exchangeMemberState(target, source);
  expect((await exchangeMemberState(phone, source)).ready).toBe(false);
  expect(phone.peer.sqlite.prepare('SELECT superseded_at FROM sync_group_removal_decisions').pluck().get(),
    'the phone has heard the removal was undone').not.toBeNull();
  await settleAll(world, true);
  await edit(world, target, 'sim-t2', 'Edited after rejoining');
  await expectWhole(world, 'sim-t2', 'Edited after rejoining');
}

/** A phone still listing a computer from before its removal does not bring it back after it leaves again. */
export async function rejoiningPhoneLeavesADepartedComputerOut(world: SimWorld) {
  const [source, target, phone] = world.devices as Devices;
  await leave(world, phone);
  await remove(world, source, target);
  await simRound(world, source, target);
  await join(world, target, source, 'merge');
  await settleAll(world, true);
  await leave(world, target);
  await join(world, phone, source, 'merge');
  await settleAll(world, true);
  expect([...brokenInvariants(world), ...membershipProblems(world)]).toEqual([]);
}

/** Nor does a phone that last saw the very membership the computer has since left. */
export async function phoneHoldingTheLastMembershipLeavesADepartedComputerOut(world: SimWorld) {
  const [source, target] = world.devices as Devices;
  await remove(world, source, target);
  await simRound(world, source, target);
  await join(world, target, source, 'merge');
  await settleAll(world, true);
  await leave(world, target);
  await settleAll(world, true);
  expect([...brokenInvariants(world), ...membershipProblems(world)]).toEqual([]);
}

/** A computer replaces the group's data right after a phone merged in; the phone takes that overwrite too. */
export async function overwriteAfterAMergeReachesTheMergedPhone(world: SimWorld,
  { syncedFirst, skewMs }: { syncedFirst: boolean; skewMs: number }) {
  const [source, target, , pocket] = world.devices as Devices;
  pocket.skewMs = skewMs;
  await leave(world, target);
  await join(world, pocket, source, 'merge');
  if (syncedFirst) await simRound(world, pocket, source);
  await join(world, target, source, 'overwrite');
  await simRound(world, source, target);
  expect(await simRound(world, pocket, source)).toEqual([]);
  await edit(world, target, 'sim-t2', 'Edited after the overwrite');
  await expectWhole(world, 'sim-t2', 'Edited after the overwrite');
}

/** A phone with a fast clock hears that the computer it joined through left. */
export async function fastPhoneHearsItsProviderLeave(world: SimWorld) {
  const [source, target, , pocket] = world.devices as Devices;
  pocket.skewMs = 5 * 60_000;
  await join(world, pocket, target, 'use-group');
  await simRound(world, pocket, target);
  await leave(world, target);
  await settleAll(world, true);
  for (const device of [source, pocket]) {
    expect(device.peer.sqlite.prepare('SELECT state FROM sync_group_devices WHERE device_identity_key = ?')
      .pluck().get(target.peer.deviceId), device.id).toBe('left');
  }
}
