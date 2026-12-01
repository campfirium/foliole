// One seed of "work together, work apart, merge back": whatever either side did apart, merging only adds.
import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { closeTopic } from './syncSimulatorAnchorOps.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { leave, membershipProblems, remove } from './syncSimulatorMembership.testSupport.js';
import { mergeAndCheck } from './syncSimulatorMergeCheck.testSupport.js';
import { randomEdit } from './syncSimulatorOps.testSupport.js';
import { randomRound, settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { withWorld } from './syncSimulatorRun.testSupport.js';
import { isMember, type SimDevice, type SimWorld } from './syncSimulatorWorld.testSupport.js';

const OWN = [['sim-own-root', null, 'folder'], ['sim-own-topic', 'sim-own-root', 'topic'],
  ['sim-own-gone', 'sim-own-root', 'topic'], ['sim-own-item', 'sim-own-root', 'item']] as const;

/** A phone that never joined has its own notes: a merge that brought nothing could not fail. */
async function seedOwnLibrary(world: SimWorld, device: SimDevice) {
  const actions = actionsFor(device);
  for (const [nodeId, parentNodeId, kind] of OWN) {
    const marker = kind === 'folder' ? '' : `«e${world.next()}»`;
    const at = world.at(device);
    await actions.create({ nodeId, parentNodeId: parentNodeId as string, kind, title: nodeId, content: marker,
      reveal: kind === 'item' ? 'Answer' : null, at });
    if (marker) world.record(device, { nodeId, kind: 'content', marker });
  }
  world.log(device, 'own library before joining');
}

/** Clocks stay true: what a merge keeps depends on what was written before it. */
async function act(world: SimWorld, devices: readonly SimDevice[], steps: number) {
  for (let step = 0; step < steps; step++) {
    if (world.random.next() < 0.25) await randomRound(world);
    else await randomEdit(world, world.random.pick(devices), { steadyClocks: true });
  }
}

async function separate(world: SimWorld, source: SimDevice, device: SimDevice) {
  if (world.random.next() < 0.5) await leave(world, device);
  else {
    await remove(world, source, device);
    await simRound(world, source, device);
    if (isMember(device)) throw new Error(`${device.id} did not hear it was removed`);
  }
}

async function workApartAndMerge(world: SimWorld) {
  const [source, target, observer, pocket] = world.devices as [SimDevice, SimDevice, SimDevice, SimDevice];
  await act(world, world.members, 16);
  await settleAll(world);
  const joiner = world.random.pick([target, observer, pocket]);
  if (joiner === pocket) await seedOwnLibrary(world, pocket);
  else await separate(world, source, joiner);
  // The joining device acts as often as all the others together.
  await act(world, [...world.members, joiner, joiner], 30);
  for (const device of world.devices) await closeTopic(world, device);
  await settleAll(world);
  const provider = world.random.pick(world.members.filter(device => device.desktop));
  const { differing, problems } = await mergeAndCheck(world, joiner, provider);
  return [...problems, ...brokenInvariants(world, differing), ...membershipProblems(world)];
}

export async function runMergeSeed(seed: number, ids: (next: (() => string) | null) => void) {
  let trace: string[] = [];
  const problems = await withWorld(seed, ids, async world => {
    trace = world.trace;
    return workApartAndMerge(world);
  }).catch((error: unknown) => [error instanceof Error ? error.stack ?? error.message : String(error)]);
  if (process.env.FOLIOLE_SYNC_SIM_TRACE) process.stdout.write(`merge seed ${seed}\n${trace.join('\n')}\n`);
  if (!problems.length) return;
  throw new Error(`sync simulator merge seed ${seed} failed\n${problems.slice(0, 12).join('\n')}\n\nsteps:\n${trace.join('\n')}
\nreplay: FOLIOLE_SYNC_SIM_SEED=${seed} node scripts/with-resource-gate.mjs node-heavy -- npm run test:sqlite:electron -- electron/sync/syncSimulator.integration.test.ts`);
}
