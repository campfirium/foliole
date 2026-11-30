// Sync between two devices: ordinary, delivered twice or cut off, and the final rounds that must settle.
import type { FramedSyncInventoryDifference } from '../../lib/core/sync/framedSyncInventory.js';
import { readFramedSyncInventory } from '../../lib/core/sync/framedSyncInventoryRead.js';
import { runRequestSyncDatabaseRound } from '../../lib/core/sync/requestSyncDatabaseRound.js';
import { deliverBatch, remainingDifferences } from '../database/syncEdgeLibrary.testSupport.js';

import { knownDefectNodes, type ObjectFailure } from './syncSimulatorKnownDefects.testSupport.js';
import { publishPending } from './syncSimulatorPublish.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

export type RoundMode = 'normal' | 'twice' | 'interrupted';

const INTERRUPTED = 'request_sync_http_interrupted';
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/** One production round; returns the object errors it reported. A cut-off round is not a failure by itself. */
export async function simRound(left: SimDevice, right: SimDevice, mode: RoundMode = 'normal', keep = 0) {
  const failures: ObjectFailure[] = [];
  const deliver = async (differences: readonly FramedSyncInventoryDifference[]) => {
    await publishPending(left, right);
    return differences[0]?.direction === 'local_to_remote'
      ? deliverBatch(left.peer, right.peer, differences) : deliverBatch(right.peer, left.peer, differences);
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
  }
  return failures;
}

/** Every pair that can reach each other; the phone only talks to computers. */
export function pairs(devices: readonly SimDevice[]) {
  return devices.flatMap((left, index) => devices.slice(index + 1)
    .filter(right => left.desktop || right.desktop).map(right => [left, right] as const));
}

export async function randomRound(world: SimWorld) {
  const [first, second] = world.random.pick(pairs(world.devices));
  const [left, right] = world.random.next() < 0.5 ? [first, second] : [second, first];
  const mode = world.random.pick<RoundMode>(['normal', 'normal', 'normal', 'twice', 'interrupted']);
  const keep = world.random.int(3);
  world.at(left);
  world.log(left, `sync with ${right.id}${mode === 'normal' ? '' : ` (${mode}${mode === 'interrupted' ? ` after ${keep}` : ''})`}`);
  await simRound(left, right, mode, keep);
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
export async function settleAll(world: SimWorld, strict = false, maxPasses = 4) {
  let failures: ObjectFailure[] = [];
  let open: Array<{ nodeId: string; where: string }> = [];
  for (let pass = 1; pass <= maxPasses; pass++) {
    failures = [];
    for (const [left, right] of pairs(world.devices)) {
      world.at(left);
      failures.push(...await simRound(left, right));
    }
    open = await openDifferences(world);
    if (!open.length && !failures.length) return new Set<string>();
  }
  const known = strict ? new Set<string>() : knownDefectNodes(world, failures);
  if ([...open, ...failures].every(entry => known.has(entry.nodeId))) return known;
  const line = (entry: { nodeId: string; where: string }) => `${entry.where}/${entry.nodeId}`;
  throw new Error(`not stuck: after ${maxPasses} passes\n  differing: ${open.map(line).join('\n  ')}
  errors: ${failures.map(failure => `${line(failure)}: ${failure.message}`).join('\n  ')}`);
}
