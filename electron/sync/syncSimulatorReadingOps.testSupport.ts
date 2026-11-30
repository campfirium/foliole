// Reading progress, its undo and review grades.
import { actionsFor, liveNodes, type SimStep } from './syncSimulatorActions.testSupport.js';
import { type ReadingProfile, storedReading } from './syncSimulatorWorld.testSupport.js';

const DAY = 86_400_000;

const act: SimStep = async (world, device, nodes) => {
  const topics = liveNodes(nodes).filter(node => node.kind === 'topic');
  if (!topics.length) return false;
  const node = world.random.pick(topics);
  const before = storedReading(device, node.id);
  const at = world.at(device);
  const state = world.random.pick(['active', 'done', 'dismissed']);
  const after = { intervalDurationMs: DAY, intervalGrowthFactor: 1.3, lastHandledAt: at,
    nextAt: new Date(Date.parse(at) + DAY).toISOString(), priority: 1 + world.random.int(5), readingPosition: 0,
    repetitionCount: (before?.repetitionCount ?? 0) + 1, state };
  world.log(device, `reading ${node.id} -> ${state} #${after.repetitionCount}`);
  await actionsFor(device).saveReading(node.id, after, at);
  device.undoable.set(node.id, { before, after });
  world.record(device, { nodeId: node.id, kind: 'reading' });
  return true;
};

/** Compares the shared columns; the scroll position stays on each device. */
const shared = (reading: ReadingProfile | null) => reading && [reading.intervalDurationMs, reading.intervalGrowthFactor,
  reading.lastHandledAt, reading.nextAt, reading.priority, reading.repetitionCount, reading.state].join('|');

export const sameReading = (left: ReadingProfile | null, right: ReadingProfile | null) => shared(left) === shared(right);

/** Undo is refused when the stored reading is no longer the one this device wrote, as in the app. */
const undo: SimStep = async (world, device, nodes) => {
  const open = [...device.undoable].filter(([nodeId, entry]) =>
    liveNodes(nodes).some(node => node.id === nodeId) && sameReading(storedReading(device, nodeId), entry.after));
  if (!open.length) return false;
  const [nodeId, entry] = world.random.pick(open);
  const at = world.at(device);
  const target = entry.before ? `${entry.before.state} #${entry.before.repetitionCount}` : 'none';
  world.log(device, `undo reading ${nodeId} -> ${target}`);
  await actionsFor(device).saveReading(nodeId, entry.before, at, true);
  device.undoable.delete(nodeId);
  world.record(device, { nodeId, kind: 'undo', reading: entry.before });
  return true;
};

const forget: SimStep = async (world, device, nodes) => {
  const candidates = liveNodes(nodes).filter(node => storedReading(device, node.id));
  if (!candidates.length) return false;
  const node = world.random.pick(candidates);
  const at = world.at(device);
  world.log(device, `forget reading ${node.id}`);
  await actionsFor(device).saveReading(node.id, null, at);
  device.undoable.delete(node.id);
  world.record(device, { nodeId: node.id, kind: 'reading' });
  return true;
};

const review: SimStep = async (world, device, nodes) => {
  const items = liveNodes(nodes).filter(node => node.kind === 'item');
  if (!items.length) return false;
  const node = world.random.pick(items);
  const opId = world.random.uuid();
  const grade = (1 + world.random.int(4)) as 1 | 2 | 3 | 4;
  const at = world.at(device);
  world.log(device, `review ${node.id} grade ${grade}`);
  await actionsFor(device).review(node.id, opId, grade, at);
  world.reviews.push({ opId, nodeId: node.id, write: world.record(device, { nodeId: node.id, kind: 'review' }) });
  return true;
};

export const readingSteps = { act, undo, forget, review };
