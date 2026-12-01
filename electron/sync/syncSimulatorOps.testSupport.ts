// What a device may do next. Each step picks only what its own library currently allows, like the UI would.
import { actionsFor, liveNodes, openFolders, type SimStep } from './syncSimulatorActions.testSupport.js';
import { anchorSteps } from './syncSimulatorAnchorOps.testSupport.js';
import { readingSteps } from './syncSimulatorReadingOps.testSupport.js';
import { stateSteps } from './syncSimulatorStateOps.testSupport.js';
import { type SimDevice, simNodes, type SimWorld, subtreeIds } from './syncSimulatorWorld.testSupport.js';

const versionOf = (device: SimDevice, nodeId: string) => String(device.peer.sqlite
  .prepare('SELECT current_version_id FROM nodes WHERE id = ?').pluck().get(nodeId) ?? '');

const edit: SimStep = async (world, device, nodes) => {
  const candidates = liveNodes(nodes).filter(node => node.kind !== 'folder' && node.current_version_id);
  if (!candidates.length) return false;
  const node = world.random.pick(candidates);
  const marker = `«e${world.next()}»`;
  const at = world.at(device);
  world.log(device, `edit ${node.id} ${marker}`);
  await actionsFor(device).edit(node, `${node.content}\n${marker}`, at);
  world.record(device, { nodeId: node.id, kind: 'content', marker, versionId: versionOf(device, node.id) });
  return true;
};

const create: SimStep = async (world, device, nodes) => {
  const folders = openFolders(nodes);
  if (!folders.length) return false;
  const parent = world.random.pick(folders);
  const nodeId = `sim-new-${world.next()}`;
  const marker = `«e${world.next()}»`;
  const at = world.at(device);
  world.log(device, `create ${nodeId} under ${parent.id}`);
  await actionsFor(device).create({ nodeId, parentNodeId: parent.id, kind: 'topic', title: nodeId, content: marker,
    reveal: null, at });
  world.record(device, { nodeId, kind: 'content', marker, versionId: versionOf(device, nodeId) });
  return true;
};

function recordStructure(world: SimWorld, device: SimDevice, nodeIds: string[], kind: 'structure' | 'purge') {
  for (const nodeId of nodeIds) {
    device.undoable.delete(nodeId);
    world.record(device, { nodeId, kind });
  }
}

const trash: SimStep = async (world, device, nodes) => {
  const candidates = liveNodes(nodes);
  if (!candidates.length) return false;
  const root = world.random.pick(candidates).id;
  const ids = subtreeIds(nodes, root).filter(id => !nodes.find(node => node.id === id)!.deleted_at);
  const at = world.at(device);
  world.log(device, `trash ${ids.join(' ')}`);
  await actionsFor(device).trash(ids, at);
  recordStructure(world, device, ids, 'structure');
  return true;
};

const restore: SimStep = async (world, device, nodes) => {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const roots = nodes.filter(node => node.deleted_at && (!node.parent_id || !byId.get(node.parent_id)?.deleted_at));
  if (!roots.length) return false;
  const ids = subtreeIds(nodes, world.random.pick(roots).id).filter(id => byId.get(id)!.deleted_at);
  const at = world.at(device);
  world.log(device, `restore ${ids.join(' ')}`);
  await actionsFor(device).restore(ids, at);
  recordStructure(world, device, ids, 'structure');
  return true;
};

const purge: SimStep = async (world, device, nodes) => {
  const candidates = nodes.filter(node => node.deleted_at);
  if (!candidates.length) return false;
  const ids = subtreeIds(nodes, world.random.pick(candidates).id);
  if (ids.some(id => !nodes.find(node => node.id === id)!.deleted_at)) return false;
  world.at(device);
  world.log(device, `delete permanently ${ids.join(' ')}`);
  await actionsFor(device).purge(ids);
  recordStructure(world, device, ids, 'purge');
  return true;
};

const move: SimStep = async (world, device, nodes) => {
  const candidates = liveNodes(nodes).filter(node => node.current_version_id);
  if (!candidates.length) return false;
  const node = world.random.pick(candidates);
  const inside = new Set(subtreeIds(nodes, node.id));
  const targets = openFolders(nodes).filter(target => !inside.has(target.id) && target.id !== node.parent_id);
  if (!targets.length) return false;
  const target = world.random.pick(targets);
  const at = world.at(device);
  world.log(device, `move ${node.id} under ${target.id}`);
  await actionsFor(device).move(node, target.id, at);
  world.record(device, { nodeId: node.id, kind: 'structure' });
  return true;
};

const skewClock: SimStep = async (world, device) => {
  device.skewMs = world.random.pick([0, -2 * 60_000, -15 * 60_000, 5 * 60_000]);
  world.log(device, `clock set to ${device.skewMs / 60_000} minutes`);
  return true;
};

/** Weighted: reading, undo and edits dominate because that is where devices collide. */
const STEPS: [SimStep, number][] = [[edit, 5], [create, 2], [trash, 2], [restore, 2], [purge, 2], [move, 4],
  [readingSteps.act, 5], [readingSteps.undo, 4], [readingSteps.forget, 1], [readingSteps.review, 2], [skewClock, 1],
  [stateSteps.synonym, 1], [stateSteps.readwise, 1], [stateSteps.scheduler, 1], [stateSteps.dailyCount, 2],
  [stateSteps.importText, 2], [stateSteps.list, 2],
  [anchorSteps.editBeforeAnchor, 3], [anchorSteps.openTopic, 4]];

export async function randomEdit(world: SimWorld, device: SimDevice, { steadyClocks = false } = {}) {
  const steps = steadyClocks ? STEPS.filter(([step]) => step !== skewClock) : STEPS;
  const total = steps.reduce((sum, [, weight]) => sum + weight, 0);
  for (let attempt = 0; attempt < 8; attempt++) {
    let roll = world.random.int(total);
    const [step] = steps.find(([, weight]) => (roll -= weight) < 0)!;
    if (await step(world, device, simNodes(device))) return;
  }
}
