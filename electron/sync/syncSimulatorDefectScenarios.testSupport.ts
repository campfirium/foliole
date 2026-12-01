// Fixed sequences recording unfixed product defects as they behave today. Invert each together with its fix and delete
// the matching allowance. See README-sync-tests.md.
import { expect } from 'vitest';

import { join, leave } from './syncSimulatorMembership.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

type Devices = [SimDevice, SimDevice, SimDevice, SimDevice];

const value = (device: SimDevice, sql: string, key: string) =>
  device.peer.sqlite.prepare(sql).pluck().get(key) as string | null | undefined;

/**
 * A computer joins by overwrite minutes after a phone merged in; the phone never takes the overwrite. With `wait`
 * past the clock margin the same sequence goes through.
 */
export async function overwriteAfterAMerge(world: SimWorld, wait: number) {
  const [source, target, , pocket] = world.devices as Devices;
  await leave(world, target);
  await join(world, pocket, source, 'merge');
  await simRound(world, pocket, source);
  world.wait(wait);
  await join(world, target, source, 'overwrite');
  await simRound(world, source, target);
  const next = simRound(world, pocket, source);
  if (wait) await expect(next).resolves.toEqual([]);
  else await expect(next).rejects.toThrow('node_version_peer_restore_requires_rejoin');
}

/** A phone with a fast clock keeps listing the computer it joined through after that one left. */
export async function fastPhoneKeepsItsDepartedProvider(world: SimWorld) {
  const [source, target, , pocket] = world.devices as Devices;
  pocket.skewMs = 5 * 60_000;
  await join(world, pocket, target, 'use-group');
  await simRound(world, pocket, target);
  await leave(world, target);
  await settleAll(world, true);
  const state = (device: SimDevice) =>
    value(device, 'SELECT state FROM sync_group_devices WHERE device_identity_key = ?', target.peer.deviceId);
  expect([state(source), state(pocket)]).toEqual(['left', 'active']);
}
