// Fixed sequences about highlights and clozes. Each states what must hold.
import { expect } from 'vitest';

import type { SelectionAnnotationPayload } from '../../src/shared/selectionAnnotationActions.js';

import { actionsFor } from './syncSimulatorActions.testSupport.js';
import { brokenInvariants } from './syncSimulatorInvariants.testSupport.js';
import { onDevice } from './syncSimulatorMembers.testSupport.js';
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

/** The phone's own highlight action, passed in by the test: a computer module may not import the phone shell. */
type PhoneHighlight = (args: { deviceId: string; kind: 'highlight'; payload: SelectionAnnotationPayload; snapshot: never })
  => Promise<{ nodeId: string } | null | undefined>;

/**
 * The phone highlights a word of a topic while a computer adds a line before it. The computers receive a highlight
 * placed on the text they have just replaced, and the topic itself does not change for them again.
 */
export async function highlightMadeOnTheOldTextReachesTheComputers(world: SimWorld, highlightOnPhone: PhoneHighlight) {
  const [source, , phone] = world.devices as [SimDevice, SimDevice, SimDevice];
  world.at(phone);
  const made = await onDevice(phone, () => highlightOnPhone({
    deviceId: phone.id, kind: 'highlight', snapshot: { nodeOrder: [], nodesById: {}, trashedNodeIds: [] } as never,
    payload: { anchorId: 'sim-h9-anchor', clozeContent: '', parentNodeId: 'sim-a1', selectionText: 'Body',
      entries: [{ locator: { from: 0, to: 4, originalText: 'Body' } }] }
  }));
  await edit(world, source, 'sim-a1', 'first\nBody of sim-a1');
  await settleAll(world);
  const places = world.members.map(device => JSON.parse((device.peer.sqlite.prepare('SELECT anchor_link FROM nodes WHERE id = ?')
      .pluck().get(made!.nodeId)) as string).locator.from);
  expect(places).toEqual(world.members.map(() => 'first\n'.length));
  expect(brokenInvariants(world)).toEqual([]);
  // The computers' repairs must not keep answering each other.
  const versions = () => world.members.map(device => device.peer.sqlite
    .prepare('SELECT version_id FROM node_sync_versions WHERE object_id = ? ORDER BY version_id').pluck().all(made!.nodeId));
  const settled = versions();
  await settleAll(world, true);
  await settleAll(world, true);
  expect(versions()).toEqual(settled);
  expect(world.members.filter(device => device.desktop && device.peer.sqlite
    .prepare('SELECT 1 FROM nodes WHERE sync_dirty = 1 AND id = ?').get(made!.nodeId))).toEqual([]);
}
