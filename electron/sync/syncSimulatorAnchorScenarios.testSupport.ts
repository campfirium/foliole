// Fixed sequences about highlights and clozes. Each states what must hold.
import { expect } from 'vitest';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { settleAll, simRound } from './syncSimulatorRounds.testSupport.js';
import { node } from './syncSimulatorScenarios.testSupport.js';
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

async function edit(world: SimWorld, device: SimDevice, nodeId: string, content: string) {
  const at = world.at(device);
  await actionsFor(device).edit(node(device, nodeId), content, at);
}

/**
 * Known defect: the phone and a computer edit one highlight apart, another computer merges the two, and before the
 * merge reaches the phone it receives a change of the highlight's topic and stamps the highlight on its own. It then
 * refuses the merge for good. Invert the last expectations together with the fix.
 */
export async function stampedPhoneRefusesAMergedHighlight(world: SimWorld, phoneEditsFirst: boolean) {
  const [source, target, phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  if (phoneEditsFirst) await edit(world, phone, 'sim-h1', 'Body\nfrom the phone');
  await edit(world, source, 'sim-h1', 'Body\nfrom the computer');
  if (!phoneEditsFirst) await edit(world, phone, 'sim-h1', 'Body\nfrom the phone');
  await simRound(world, phone, target);
  await edit(world, target, 'sim-a1', 'Body of sim-a1\nmore');
  await simRound(world, phone, target);
  await simRound(world, source, target);
  expect(await settleAll(world)).toEqual(new Map([['sim-h1', new Set([phone.id])]]));
  expect(node(source, 'sim-h1').current_version_id).toBe(node(target, 'sim-h1').current_version_id);
  expect(node(phone, 'sim-h1').current_version_id).not.toBe(node(source, 'sim-h1').current_version_id);
}

/**
 * Known defect: the phone edits a highlight while a computer adds a line before it in the topic. The phone moves the
 * highlight by itself and then refuses the merged highlight, which still points at the old place. Invert the last
 * expectations together with the fix.
 */
export async function phoneThatMovedAHighlightRefusesItsMerge(world: SimWorld) {
  const [source, , phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  await edit(world, phone, 'sim-h1', 'Body\nfrom the phone');
  await edit(world, source, 'sim-a1', 'first\nBody of sim-a1');
  expect(await settleAll(world)).toEqual(new Map([['sim-h1', new Set([phone.id])]]));
  const from = (device: SimDevice) => JSON.parse(node(device, 'sim-h1').anchor_link!).locator.from as number;
  expect([from(source), from(phone)]).toEqual([0, 'first\n'.length]);
  expect(node(phone, 'sim-h1').current_version_id).not.toBe(node(source, 'sim-h1').current_version_id);
}
