// Random steps for settings and the records that are not nodes.
import { actionsFor, liveNodes, openFolders, type SimStep } from './syncSimulatorActions.testSupport.js';
import { addToList, importTextFile, saveRetention, saveSynonyms, setUpReadwise, synonymDocument }
  from './syncSimulatorStateActions.testSupport.js';
import { storedReading } from './syncSimulatorWorld.testSupport.js';

const DAY = 86_400_000;

const synonym: SimStep = async (world, device) => {
  if (!device.desktop) return false;
  const stamp = world.next();
  const at = world.at(device);
  world.log(device, `add synonym ${stamp}`);
  await saveSynonyms(device, `${synonymDocument(device)}word${stamp} | term${stamp}\n`, at);
  return true;
};

const readwise: SimStep = async (world, device) => {
  if (!device.desktop || !await setUpReadwise(device, world.at(device))) return false;
  world.log(device, 'set up Readwise');
  return true;
};

const scheduler: SimStep = async (world, device) => {
  const retention = world.random.pick([0.8, 0.85, 0.9, 0.95]);
  const at = world.at(device);
  world.log(device, `set retention ${retention}`);
  await saveRetention(device, retention, at);
  return true;
};

/** Finishing a Topic review also counts it on that day of the calendar. */
const dailyCount: SimStep = async (world, device, nodes) => {
  const topics = liveNodes(nodes).filter(node => node.kind === 'topic');
  if (!topics.length) return false;
  const node = world.random.pick(topics);
  const before = storedReading(device, node.id);
  const at = world.at(device);
  const day = at.slice(0, 10);
  const after = { intervalDurationMs: DAY, intervalGrowthFactor: 1.3, lastHandledAt: at,
    nextAt: new Date(Date.parse(at) + DAY).toISOString(), priority: before?.priority ?? 3, readingPosition: 0,
    repetitionCount: (before?.repetitionCount ?? 0) + 1, state: 'active' };
  world.log(device, `finish Topic review ${node.id} on ${day}`);
  await actionsFor(device).saveReading(node.id, after, at, false, day);
  device.undoable.delete(node.id);
  world.record(device, { nodeId: node.id, kind: 'reading' });
  const counted = device.peer.sqlite.prepare('SELECT id FROM topic_daily_count_entries WHERE day_key = ? AND node_id = ?')
    .pluck().get(day, node.id) as string;
  world.record(device, { nodeId: node.id, kind: 'state',
    held: { table: 'topic_daily_count_entries', column: 'id', value: counted } });
  return true;
};

const importText: SimStep = async (world, device, nodes) => {
  const folders = openFolders(nodes);
  if (!folders.length) return false;
  const parent = world.random.pick(folders);
  const title = `sim-import-${world.next()}`;
  const uuid = world.random.uuid();
  const at = world.at(device);
  world.log(device, `import ${title} under ${parent.id}`);
  const imported = await importTextFile(device, title, `Body of ${title}`, parent.id, at, uuid);
  world.record(device, { nodeId: imported.nodeId, kind: 'state',
    held: { table: 'import_sources', column: 'source_fingerprint', value: imported.fingerprint } });
  return true;
};

/** Dives and manual indexes are made and filled on a computer. */
const list: SimStep = async (world, device, nodes) => {
  // A Dive takes neither a highlight nor a topic that sits under another topic.
  const topics = liveNodes(nodes).filter(node => node.kind === 'topic' && node.id.startsWith('sim-'));
  const dived = topics.filter(node => !node.anchor_link
    && nodes.find(parent => parent.id === node.parent_id)?.kind === 'folder');
  if (!device.desktop || !dived.length) return false;
  const kind = world.random.pick(['dive', 'index'] as const);
  const source = world.random.pick(kind === 'dive' ? dived : topics).id;
  const title = `${kind} ${world.next()}`;
  world.at(device);
  world.log(device, `add ${source} to ${kind}`);
  await addToList(device, kind, title, [source]);
  return true;
};

export const stateSteps = { synonym, readwise, scheduler, dailyCount, importText, list };
