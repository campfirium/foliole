// Sync between two devices: ordinary, delivered twice or cut off, a replacement of one side, and the final
// rounds that must settle.
import type { FramedSyncInventoryDifference } from '../../lib/core/sync/framedSyncInventory.js';
import { readFramedSyncInventory, readFramedSyncOverwriteInventory, readRequestSyncInventorySnapshot }
  from '../../lib/core/sync/framedSyncInventoryRead.js';
import { runRequestSyncDatabaseRound } from '../../lib/core/sync/requestSyncDatabaseRound.js';
import { runRequestSyncOverwriteRound } from '../../lib/core/sync/requestSyncOverwriteRound.js';
import { recordCompletedSyncGroupRound } from '../../lib/core/sync/syncGroupCoverageStore.js';
import { prepareSyncGroupOverwrite, type SyncGroupOverwriteProgress }
  from '../../lib/core/sync/syncGroupOverwriteProgress.js';
import type { SyncGroupMemberStatePayload } from '../../lib/platform/syncGroupMemberStateContract.js';
import { context } from '../database/requestSyncRestoreRecovery.testSupport.js';
import { deliverBatch, remainingDifferences } from '../database/syncEdgeLibrary.testSupport.js';

import { dropTopic } from './syncSimulatorAnchorOps.testSupport.js';
import { collectHistory, noteResidue } from './syncSimulatorHistory.testSupport.js';
import { knownDefectNodes, type ObjectFailure, type StrandedNodes } from './syncSimulatorKnownDefects.testSupport.js';
import { adoptionOf, exchangeMemberState, inGroup, pendingRestoreOf } from './syncSimulatorMembers.testSupport.js';
import { publishPending } from './syncSimulatorPublish.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

export type RoundMode = 'normal' | 'twice' | 'interrupted';

const INTERRUPTED = 'request_sync_http_interrupted';
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/** The two exchange member state; null when the round stops there. */
async function meet(world: SimWorld, left: SimDevice, right: SimDevice) {
  const members = await exchangeMemberState(left, right);
  if (members.responderCollects) await collectHistory(world, right);
  // A removed device finds out here and leaves.
  for (const device of [left, right]) if (!inGroup(device)) world.leaveBehind(device);
  const why = members.exited ? 'exited' : members.blocked ? 'blocked'
    : !members.ready && !members.restoreFromPeer ? 'not ready' : null;
  if (!why) return members;
  world.trace.push(`${left.id}<>${right.id} skipped: ${why}`);
  return null;
}

/**
 * One production round: the two exchange member state, then either one overwrites itself from the other (joining,
 * a restore, a confirmed return after expiry) or they sync both ways. Returns the object errors reported; a
 * cut-off round is not a failure by itself.
 */
export async function simRound(world: SimWorld, a: SimDevice, b: SimDevice, mode: RoundMode = 'normal', keep = 0) {
  const failures: ObjectFailure[] = [];
  if (!inGroup(a) || !inGroup(b)) return failures;
  // A phone receiving a library talks only to the device it receives from (companionSyncCoordinator.ts), and to the
  // others once that one no longer answers.
  if ((!a.desktop && receivesElsewhere(world, a, b)) || (!b.desktop && receivesElsewhere(world, b, a))) return failures;
  await publishPending(a, b);
  const [left, right] = dialingOrder(a, b);
  const members = await meet(world, left, right);
  if (!members) return failures;
  const overwriteId = adoptionOf(left)?.libraryEpoch ?? members.restoreFromPeer ?? pendingOverwrite(left)?.overwriteId;
  if (overwriteId) return overwriteFrom(world, right, left, overwriteId, members.responderState);
  // The member state just exchanged may already move the group line.
  await collectHistory(world, left);
  const states = new Map([[left, members.initiatorState], [right, members.responderState]]);
  const startedAt = new Date().toISOString();
  const deliver = async (differences: readonly FramedSyncInventoryDifference[]) => {
    await publishPending(left, right);
    const [from, to] = differences[0]?.direction === 'local_to_remote' ? [left, right] : [right, left];
    return deliverBatch(from.peer, to.peer, differences, states.get(from)!);
  };
  try {
    await runRequestSyncDatabaseRound({
      exchangeInventory: async () => {
        await publishPending(left, right);
        return { local: await readFramedSyncInventory(left.peer.db), remote: await readFramedSyncInventory(right.peer.db) };
      },
      transferObjects: async differences => {
        if (mode === 'interrupted') {
          if (keep > 0) await deliver(differences.slice(0, keep));
          throw new Error(INTERRUPTED);
        }
        if (mode === 'twice') await deliver(differences);
        return deliver(differences);
      },
      reportObjectError: (difference, error) => {
        failures.push({ nodeId: difference.globalId, message: message(error),
          where: `${left.id}<>${right.id} ${difference.objectType}` });
      }
    });
  } catch (error) {
    if (message(error) !== INTERRUPTED) throw new Error(`${left.id}<>${right.id} round failed: ${message(error)}`, { cause: error });
  }
  await publishPending(left, right);
  if (!(await remainingDifferences(left.peer, right.peer)).length) {
    const seen = new Set([...left.known, ...right.known]);
    left.known = seen;
    right.known = new Set(seen);
    for (const [device, other] of [[left, right], [right, left]] as const) {
      await recordCompletedSyncGroupRound(device.peer.db, { groupId: 'group', localDeviceId: device.peer.deviceId,
        peerDeviceId: other.peer.deviceId, startedAt });
    }
    // The closing member state tells the other side the round completed. A phone that dialed collects before it.
    if (!left.desktop) await collectHistory(world, left);
    const closing = await exchangeMemberState(left, right);
    if (left.desktop) {
      if (closing.responderCollects) await collectHistory(world, right);
      await collectHistory(world, left);
    }
    noteResidue(world, [left, right]);
  }
  return failures;
}

/** This device is receiving the group's library from a member other than `other`. */
const receivesElsewhere = (world: SimWorld, device: SimDevice, other: SimDevice) => {
  const provider = adoptionOf(device)?.providerDeviceId;
  return Boolean(provider && provider !== other.peer.deviceId && world.members.some(member => member.peer.deviceId === provider));
};

/** Whoever has something to replace dials, as only the receiving side can ask for it; otherwise a phone dials. */
function dialingOrder(a: SimDevice, b: SimDevice): [SimDevice, SimDevice] {
  const replaces = (device: SimDevice, from: SimDevice) => adoptionOf(device)?.providerDeviceId === from.peer.deviceId
    || pendingRestoreOf(device)?.source === from.peer.deviceId;
  if (replaces(a, b)) return [a, b];
  if (replaces(b, a) || (a.desktop && !b.desktop)) return [b, a];
  return [a, b];
}

const pendingOverwrite = (device: SimDevice) => {
  const value = device.peer.sqlite.prepare(
    `SELECT value FROM sync_group_metadata WHERE key = 'sync_group_overwrite_progress'`).pluck().get() as string | undefined;
  return value ? JSON.parse(value) as SyncGroupOverwriteProgress : null;
};

/** `receiver` replaces its library with `provider`'s, as the production overwrite round does. */
async function overwriteFrom(world: SimWorld, provider: SimDevice, receiver: SimDevice, overwriteId: string,
  providerState: SyncGroupMemberStatePayload) {
  const failures: ObjectFailure[] = [];
  const progress = { groupId: 'group', overwriteId, providerDeviceId: provider.peer.deviceId,
    providerLibraryEpoch: providerState.library_epoch, receiverDeviceId: receiver.peer.deviceId,
    receiverLibraryEpoch: overwriteId };
  // Only what was there when the replacement began is given up; a run that resumes it must not excuse later writes.
  if (pendingOverwrite(receiver)?.overwriteId !== overwriteId) world.discardOnlyCopies(receiver);
  await prepareSyncGroupOverwrite(receiver.peer.db, progress);
  const result = await runRequestSyncOverwriteRound(receiver.peer.host, progress, {
    exchangeInventory: async () => ({ local: await readFramedSyncOverwriteInventory(receiver.peer.db, context(progress)),
      remote: await readRequestSyncInventorySnapshot(provider.peer.db) }),
    transferObjects: differences => deliverBatch(provider.peer, receiver.peer, differences, providerState),
    reportObjectError: (difference, error) => {
      failures.push({ nodeId: difference.globalId, message: message(error),
        where: `${provider.id}>${receiver.id} overwrite ${difference.objectType}` });
    }
  });
  world.trace.push(`${receiver.id} overwritten from ${provider.id}: ${result.complete ? 'done' : 'pending'}`);
  if (result.complete) {
    receiver.known = new Set(provider.known);
    receiver.undoable.clear();
    await dropTopic(receiver);
  }
  return failures;
}

/** Every pair of members that can reach each other; a phone only talks to computers. */
export function pairs(devices: readonly SimDevice[]) {
  const members = devices.filter(inGroup);
  return members.flatMap((left, index) => members.slice(index + 1)
    .filter(right => left.desktop || right.desktop).map(right => [left, right] as const));
}

export async function randomRound(world: SimWorld) {
  if (!pairs(world.devices).length) return;
  const [first, second] = world.random.pick(pairs(world.devices));
  const [left, right] = world.random.next() < 0.5 ? [first, second] : [second, first];
  const mode = world.random.pick<RoundMode>(['normal', 'normal', 'normal', 'twice', 'interrupted']);
  const keep = world.random.int(3);
  world.at(left);
  world.log(left, `sync with ${right.id}${mode === 'normal' ? '' : ` (${mode}${mode === 'interrupted' ? ` after ${keep}` : ''})`}`);
  await simRound(world, left, right, mode, keep);
}

async function openDifferences(world: SimWorld) {
  const open: Array<{ nodeId: string; where: string }> = [];
  for (const [left, right] of pairs(world.devices)) {
    open.push(...(await remainingDifferences(left.peer, right.peer)).map(difference =>
      ({ nodeId: difference.globalId, where: `${left.id}<>${right.id} ${difference.objectType}` })));
  }
  return open;
}

/**
 * Syncs every pair until a whole pass leaves no difference and no error; a healthy group needs few passes.
 * Returns the nodes a known defect leaves differing; with `strict`, there may be none.
 */
export async function settleAll(world: SimWorld, strict = false, maxPasses = 6): Promise<StrandedNodes> {
  let failures: ObjectFailure[] = [];
  let open: Array<{ nodeId: string; where: string }> = [];
  for (let pass = 1; pass <= maxPasses; pass++) {
    failures = [];
    for (const [left, right] of pairs(world.devices)) {
      world.at(left);
      failures.push(...await simRound(world, left, right));
    }
    open = await openDifferences(world);
    // A second pass carries back what members only confirmed while the first one ended.
    if (pass > 1 && !open.length && !failures.length
      && !world.members.some(device => adoptionOf(device) || pendingRestoreOf(device))) {
      return new Map();
    }
  }
  const known = strict ? null : knownDefectNodes(world, [...open, ...failures]);
  if (known) return known;
  const line = (entry: { nodeId: string; where: string }) => `${entry.where}/${entry.nodeId}`;
  throw new Error(`not stuck: after ${maxPasses} passes\n  differing: ${open.map(line).join('\n  ')}
  errors: ${failures.map(failure => `${line(failure)}: ${failure.message}`).join('\n  ')}`);
}
