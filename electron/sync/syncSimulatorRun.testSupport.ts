// One seed: build a small shared library, let the devices act and sync at random, then require the invariants.
import path from 'node:path';

import { vi } from 'vitest';

import { restoreFixture } from '../database/requestSyncRestoreRecovery.testSupport.js';

import { closeDesktopLibrary, switchDesktop } from './syncDesktopSwitch.testSupport.js';
import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { closeTopic } from './syncSimulatorAnchorOps.testSupport.js';
import { settleAndCollect } from './syncSimulatorHistory.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { adoptionOf, SIM_MEMBERS, SIM_OUTSIDER, usePhone } from './syncSimulatorMembers.testSupport.js';
import { leave, membershipProblems, randomMembershipChange } from './syncSimulatorMembership.testSupport.js';
import { randomEdit } from './syncSimulatorOps.testSupport.js';
import { randomRound, settleAll } from './syncSimulatorRounds.testSupport.js';
import { isMember, type SimDevice, simRandom, SimWorld } from './syncSimulatorWorld.testSupport.js';

const LIBRARY = [
  ['sim-root', null, 'folder'], ['sim-f1', 'sim-root', 'folder'], ['sim-f2', 'sim-root', 'folder'],
  ['sim-f3', 'sim-root', 'folder'], ['sim-t1', 'sim-f1', 'topic'], ['sim-t2', 'sim-f1', 'topic'],
  ['sim-t3', 'sim-f2', 'topic'], ['sim-i1', 'sim-f2', 'item'], ['sim-i2', 'sim-f3', 'item']
] as const;

/** Topics of their own, so fixed scenarios keep the leaf topics they work with. */
const ANCHORED = [['sim-a1', 'sim-h1', 'highlight'], ['sim-a2', 'sim-c1', 'cloze']] as const;
const bodyOf = (nodeId: string) => `Body of ${nodeId}`;

const DAY = 24 * 60 * 60_000;
/** With the closing wait this stays under the 30 days a text alternative lives. */
const MOST_WAITED_DAYS = 17;

async function seedLibrary(world: SimWorld) {
  const [first] = world.devices;
  const actions = actionsFor(first!);
  for (const [nodeId, parentNodeId, kind] of LIBRARY) {
    const at = world.at(first!);
    await actions.create({ nodeId, parentNodeId: parentNodeId as string, kind, title: nodeId,
      content: kind === 'folder' ? '' : bodyOf(nodeId), reveal: kind === 'item' ? 'Answer' : null, at });
  }
  // A highlight and a cloze made from the first word of their topic, which edits before it move.
  for (const [parentNodeId, nodeId, kind] of ANCHORED) {
    const cloze = kind === 'cloze';
    await actions.create({ nodeId: parentNodeId, parentNodeId: 'sim-root', kind: 'topic', title: parentNodeId,
      content: bodyOf(parentNodeId), reveal: null, at: world.at(first!) });
    await actions.create({ nodeId, parentNodeId, kind: cloze ? 'item' : 'topic', title: nodeId,
      content: cloze ? `[...] of ${parentNodeId}` : 'Body', reveal: cloze ? 'Body' : null, at: world.at(first!),
      anchorLink: { id: `${nodeId}-anchor`, kind, locator: { from: 0, to: 4, originalText: 'Body' } } });
  }
  for (const [nodeId, , kind] of LIBRARY) {
    if (kind !== 'topic') continue;
    const at = world.at(first!);
    // Every topic starts already read, so a later undo usually goes back to a value rather than to nothing.
    await actions.saveReading(nodeId, { intervalDurationMs: 86_400_000, intervalGrowthFactor: 1.3, lastHandledAt: at,
      nextAt: at, priority: 3, readingPosition: 0, repetitionCount: 1, state: 'active' }, at);
  }
  await settleAll(world, true);
}

async function openWorld(seed: number) {
  const fixture = await restoreFixture([...SIM_MEMBERS, SIM_OUTSIDER]);
  switchDesktop(path.join(fixture.root, 'app-start'), 'start-host');
  const device = (id: string, desktop: boolean, peer: SimDevice['peer']): SimDevice =>
    ({ id, desktop, peer, skewMs: 0, known: new Set(), undoable: new Map() });
  const devices = [device('source', true, fixture.peer('source')), device('target', true, fixture.peer('target')),
    device('observer', false, await fixture.companionPeer('observer')),
    device(SIM_OUTSIDER.id, false, await fixture.companionPeer(SIM_OUTSIDER.id, false))];
  usePhone(devices[2]!);
  return { fixture, world: new SimWorld(simRandom(seed), devices) };
}

/** Opens the seeded library on fresh devices, runs `body` against it and always releases the devices. */
export async function withWorld<T>(seed: number, ids: (next: (() => string) | null) => void,
  body: (world: SimWorld) => Promise<T>) {
  vi.useFakeTimers({ toFake: ['Date'] });
  const { fixture, world } = await openWorld(seed);
  ids(world.random.uuid);
  try {
    await seedLibrary(world);
    return await body(world);
  } finally {
    ids(null);
    vi.useRealTimers();
    await closeDesktopLibrary();
    await fixture.close();
  }
}

/**
 * A phone whose provider left goes on from another computer that knows. When the notice reached none, it cannot
 * finish receiving; the app offers to leave, which its user then does.
 */
async function abandonStrandedPhones(world: SimWorld) {
  for (const phone of world.devices.filter(device => !device.desktop && isMember(device))) {
    const provider = adoptionOf(phone)?.providerDeviceId;
    if (!provider || world.members.some(member => member.peer.deviceId === provider)) continue;
    if (world.members.some(member => member.desktop && member.peer.sqlite.prepare(`SELECT 1 FROM sync_group_devices
      WHERE device_identity_key = ? AND state = 'left'`).get(provider))) continue;
    world.trace.push(`${phone.id} gives up receiving from a computer that left`);
    await leave(world, phone);
  }
}

/** Runs one seed and fails with the seed, what broke, every step taken and how to replay it. */
export async function runSeed(seed: number, steps: number, ids: (next: (() => string) | null) => void) {
  let trace: string[] = [];
  const problems = await withWorld(seed, ids, async world => {
    trace = world.trace;
    let waited = 0;
    for (let step = 0; step < steps; step++) {
      const roll = world.random.next();
      if (roll < 0.35) await randomRound(world);
      else if (roll < 0.43) await randomMembershipChange(world);
      else if (roll < 0.47 && waited < MOST_WAITED_DAYS) {
        const days = Math.min(1 + world.random.int(4), MOST_WAITED_DAYS - waited);
        waited += days;
        world.wait(days * DAY);
        world.trace.push(`${days} days pass`);
      } else await randomEdit(world, world.random.pick(world.devices));
    }
    for (const device of world.devices) await closeTopic(world, device);
    await abandonStrandedPhones(world);
    const differing = await settleAll(world);
    const problems = [...brokenInvariants(world, differing), ...membershipProblems(world)];
    if (problems.length) return problems;
    // Collecting must not take away what the checks above just found.
    return [...await settleAndCollect(world), ...brokenInvariants(world, differing)];
  }).catch((error: unknown) => [error instanceof Error ? error.stack ?? error.message : String(error)]);
  if (process.env.FOLIOLE_SYNC_SIM_TRACE) process.stdout.write(`seed ${seed}\n${trace.join('\n')}\n`);
  if (!problems.length) return;
  throw new Error(`sync simulator seed ${seed} failed\n${problems.slice(0, 12).join('\n')}\n\nsteps:\n${trace.join('\n')}
\nreplay: FOLIOLE_SYNC_SIM_SEED=${seed} FOLIOLE_SYNC_SIM_STEPS=${steps} node scripts/with-resource-gate.mjs node-heavy -- npm run test:sqlite:electron -- electron/sync/syncSimulator.integration.test.ts`);
}

/** `FOLIOLE_SYNC_SIM_SEED=137` replays one; `FOLIOLE_SYNC_SIM_SEEDS=1-30` or `5,9` picks several. */
export function selectedSeeds(env: NodeJS.ProcessEnv, defaults: readonly number[]) {
  const spec = env.FOLIOLE_SYNC_SIM_SEED ?? env.FOLIOLE_SYNC_SIM_SEEDS;
  if (!spec) return [...defaults];
  return spec.split(',').flatMap(part => {
    const [from, to = from] = part.split('-').map(Number);
    return Array.from({ length: to! - from! + 1 }, (_, index) => from! + index);
  });
}
