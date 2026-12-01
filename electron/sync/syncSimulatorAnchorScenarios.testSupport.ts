// Fixed sequences about highlights and clozes. Each states what must hold.
import { expect } from 'vitest';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { node } from './syncSimulatorScenarios.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

async function edit(world: SimWorld, device: SimDevice, nodeId: string, content: string) {
  const at = world.at(device);
  await actionsFor(device).edit(node(device, nodeId), content, at);
}

const from = (device: SimDevice) => JSON.parse(node(device, 'sim-h1').anchor_link!).locator.from as number;

async function settleOnOneHighlight(world: SimWorld) {
  await settleAll(world, true);
  const [first, ...rest] = world.members;
  for (const device of rest) {
    expect(node(device, 'sim-h1').current_version_id).toBe(node(first!, 'sim-h1').current_version_id);
    expect(from(device)).toBe(from(first!));
  }
  expect(brokenInvariants(world)).toEqual([]);
}

/**
 * The phone and a computer edit one highlight apart, another computer merges the two, and before the merge reaches
 * the phone it receives a change of the highlight's topic and stamps the highlight on its own.
 */
export async function mergedHighlightReachesAStampedPhone(world: SimWorld, phoneEditsFirst: boolean) {
  const [source, target, phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  if (phoneEditsFirst) await edit(world, phone, 'sim-h1', 'Body\nfrom the phone');
  await edit(world, source, 'sim-h1', 'Body\nfrom the computer');
  if (!phoneEditsFirst) await edit(world, phone, 'sim-h1', 'Body\nfrom the phone');
  await simRound(world, phone, target);
  await edit(world, target, 'sim-a1', 'Body of sim-a1\nmore');
  await simRound(world, phone, target);
  await simRound(world, source, target);
  await settleOnOneHighlight(world);
}

/**
 * The phone edits a highlight while a computer adds a line before it in the topic. The phone moves the highlight by
 * itself, and the merged highlight it then receives holds the place the computer moved it to.
 */
export async function phoneThatMovedAHighlightTakesItsMerge(world: SimWorld) {
  const [source, , phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  await edit(world, phone, 'sim-h1', 'Body\nfrom the phone');
  await edit(world, source, 'sim-a1', 'first\nBody of sim-a1');
  await settleOnOneHighlight(world);
  expect(from(source)).toBe('first\n'.length);
}
