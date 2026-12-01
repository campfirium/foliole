// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { readCompanionContentSource, saveCompanionContentEdit } from '../shared/platform/companion/editing/companionContentEditing';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { loadCompanionBatchTrashNodes, maintainCompanionBatchTrashReading, withStoredTrashReadings } from '../shared/platform/companion/runtime/companionTrashSequentialReading';
import { collectCompanionBatchSubtree } from '../shared/platform/companion/runtime/companionWorkspaceBatchTrash';
import { mutateCompanionWorkspace } from '../shared/platform/companion/runtime/companionWorkspaceMutations';
import { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { loadIosCompanionWorkspaceSnapshot } from '../shared/platform/companion/sync/workspace-state/iosCompanionWorkspaceSnapshotStore';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

// Parents first. `outer` holds a topic source (`book`) whose chapters hold further topics and a folder.
const TREE = [
  ['outer', null, 'folder'], ['book', 'outer', 'topic'], ['after', 'outer', 'topic'],
  ['ch1', 'book', 'topic'], ['ch2', 'book', 'topic'], ['inner', 'book', 'folder'],
  ['p1', 'ch1', 'topic'], ['p2', 'ch1', 'topic'], ['p3', 'ch1', 'topic'], ['q1', 'ch2', 'topic'],
  ['i1', 'inner', 'topic'], ['i2', 'inner', 'topic']
] as const;
const AT = '2026-11-21T00:00:00.000Z';

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
beforeEach(async () => {
  library = await createSearchLibrary(20, 16);
  const db = library.database;
  const node = db.prepare('INSERT INTO nodes (id,parent_id,kind,title,content,created_at,updated_at) VALUES (?,?,?,?,?,?,?)');
  TREE.forEach(([id, parent, kind], index) => {
    const created = `2026-11-01T00:00:${String(index).padStart(2, '0')}.000Z`;
    node.run(id, parent, kind, id, kind === 'topic' ? 'text' : '', created, created);
  });
  // The stored child order differs from the creation order.
  const order = db.prepare("INSERT INTO parent_order_sources (parent_id,author_id,counter,child_ids_json) VALUES (?,'author',1,?)");
  order.run('book', JSON.stringify(['inner', 'ch2', 'ch1']));
  order.run('ch1', JSON.stringify(['p3', 'p2', 'p1']));
});
afterEach(async () => { await library.close(); });

function seed(sources: readonly string[], states: Record<string, string>) {
  const db = library.database;
  for (const id of sources) db.prepare('UPDATE nodes SET sequential_reading_enabled = 1 WHERE id = ?').run(id);
  const reading = db.prepare('INSERT INTO node_reading (node_id,last_handled_at,next_at,state) VALUES (?,?,?,?)');
  for (const [id, state] of Object.entries(states)) reading.run(id, AT, AT, state);
}

/** The reading changes a move to Trash plans from its own read and from a complete read. */
async function planned(roots: string[]) {
  const owner = getIosCompanionDatabaseOwner();
  return owner.readSnapshot(async db => {
    const plan = async (context: Parameters<typeof maintainCompanionBatchTrashReading>[1]) => {
      const changes = collectCompanionBatchSubtree(context.nodes, roots).filter(node => !node.deletedAt);
      const after = { ...context.nodes, ...Object.fromEntries(changes.map(node => [node.id, { ...node, deletedAt: AT, updatedAt: AT }])) };
      const readings = await maintainCompanionBatchTrashReading(db, context, after, roots, AT);
      return Object.fromEntries(readings.map(change => [change.nodeId, change.afterReading?.state]));
    };
    const snapshot = (await loadIosCompanionWorkspaceSnapshot(db))!;
    const narrow = await loadCompanionBatchTrashNodes(db, roots);
    return { narrow: await plan(narrow), complete: await plan({ nodes: snapshot.nodesById, snapshot, nodeOrder: snapshot.nodeOrder }),
      readWholeLibrary: narrow.snapshot !== null, readIds: Object.keys(narrow.nodes) };
  });
}

const active = { p3: 'active', p2: 'locked', p1: 'locked', q1: 'locked', i1: 'locked', i2: 'locked', ch2: 'locked', ch1: 'locked' };

it.each([
  ['a deep topic releases the next one in the stored order', ['book'], active, ['p3']],
  ['a chapter with its pages', ['book'], { ...active, i1: 'done', i2: 'done', ch2: 'done', q1: 'done', ch1: 'active' }, ['ch1']],
  ['the topic source itself', ['book'], active, ['book']],
  ['the topic source inside a folder source', ['outer', 'book'], { ...active, book: 'active', after: 'locked' }, ['book']],
  ['a topic below a topic source inside a folder source', ['outer', 'book'], active, ['p3']],
  ['a topic in a folder source below the topic source', ['book', 'inner'], { ...active, i1: 'active' }, ['i1']],
  ['a topic outside that nested folder source', ['book', 'inner'], active, ['p3']],
  ['an enabled topic that is not a source', ['ch1'], { p1: 'locked', p2: 'locked' }, ['p3']],
  ['stray locks with no source', [], { p1: 'locked', p2: 'locked' }, ['ch1']],
  ['finished topics ahead of the next one', ['book'], { ...active, p3: 'active', p2: 'done', p1: 'dismissed' }, ['p3']],
  ['a selection across chapters', ['book'], { ...active, q1: 'active' }, ['q1', 'p3']],
  ['a selection holding its own descendant', ['book'], active, ['ch1', 'p3']]
] as [string, string[], Record<string, string>, string[]][])('plans the same changes from a bounded read: %s', async (_name, sources, states, roots) => {
  seed(sources, states);
  const result = await planned(roots);
  expect(result.readWholeLibrary).toBe(false);
  expect(result.narrow).toEqual(result.complete);
  // The unrelated library entries are never read.
  expect(result.readIds.filter(id => /^\d+$/.test(id))).toEqual([]);
});

/** The reading changes a restore plans from its own read and from a complete read. */
async function plannedRestore(roots: string[]) {
  const owner = getIosCompanionDatabaseOwner();
  return owner.readSnapshot(async db => {
    const plan = async (context: Parameters<typeof maintainCompanionBatchTrashReading>[1]) => {
      const trashed = collectCompanionBatchSubtree(context.nodes, roots).filter(node => node.deletedAt);
      const nodes = await withStoredTrashReadings(db, context.nodes, trashed.map(node => node.id));
      const after = { ...nodes, ...Object.fromEntries(trashed.map(node => [node.id, { ...nodes[node.id]!, deletedAt: null, updatedAt: AT }])) };
      const readings = await maintainCompanionBatchTrashReading(db, { ...context, nodes }, after, roots, AT);
      return Object.fromEntries(readings.map(change => [change.nodeId, change.afterReading?.state]));
    };
    const snapshot = (await loadIosCompanionWorkspaceSnapshot(db))!;
    const narrow = await loadCompanionBatchTrashNodes(db, roots);
    return { narrow: await plan(narrow), complete: await plan({ nodes: snapshot.nodesById, snapshot, nodeOrder: snapshot.nodeOrder }),
      readWholeLibrary: narrow.snapshot !== null };
  });
}

function moveToTrash(ids: string[]) {
  for (const id of ids) library.database.prepare(`WITH RECURSIVE moved(id) AS (
    SELECT ? UNION SELECT child.id FROM nodes child JOIN moved parent ON child.parent_id = parent.id
  ) UPDATE nodes SET deleted_at = ? WHERE id IN (SELECT id FROM moved)`).run(id, AT);
}

it.each([
  ['a page that takes the slot back', ['book'], { ...active, p3: 'active', p2: 'active' }, ['p3']],
  ['a chapter with locked pages', ['book'], { ...active, ch1: 'active' }, ['ch1']],
  ['the topic source itself', ['book'], active, ['book']],
  ['a topic below a topic source inside a folder source', ['outer', 'book'], active, ['p3']],
  ['stray locks with no source', [], { p1: 'locked', p2: 'locked' }, ['ch1']],
  ['a selection across chapters', ['book'], { ...active, q1: 'active' }, ['q1', 'p3']]
] as [string, string[], Record<string, string>, string[]][])('plans the same restore from a bounded read: %s', async (_name, sources, states, roots) => {
  seed(sources, states);
  moveToTrash(roots);
  const result = await plannedRestore(roots);
  expect(result.readWholeLibrary).toBe(false);
  expect(result.narrow).toEqual(result.complete);
});

it('releases the next page in the stored order', async () => {
  seed(['book'], { i1: 'done', i2: 'done', ch2: 'done', q1: 'done', ch1: 'done', p3: 'active', p2: 'locked', p1: 'locked' });
  expect((await planned(['p3'])).narrow).toEqual({ p2: 'active' });
});

it('writes the next page when a single topic under a topic source moves to Trash', async () => {
  // A real move needs versioned entries, so these are created through the write path.
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'shelf', kind: 'folder', parentNodeId: null, title: 'Shelf' });
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'novel', kind: 'topic', parentNodeId: 'shelf', title: 'Novel' });
  for (const id of ['a', 'b', 'c']) {
    await mutateCompanionWorkspace({ type: 'create', nodeId: id, kind: 'topic', parentNodeId: 'novel', title: id });
    // Only topics with text take part in Sequential Reading.
    const source = await readCompanionContentSource(id);
    await saveCompanionContentEdit({ nodeId: id, baseVersionId: source.versionId, versionId: `text-${id}`, content: 'text', updatedAt: AT });
  }
  seed(['novel'], { a: 'active', b: 'locked', c: 'locked' });

  await mutateCompanionWorkspace({ type: 'delete', nodeId: 'a' });

  expect(library.database.prepare("SELECT node_id, state FROM node_reading WHERE node_id IN ('b', 'c') ORDER BY node_id").all())
    .toEqual([{ node_id: 'b', state: 'active' }, { node_id: 'c', state: 'locked' }]);
});

it('keeps a later topic locked while a done topic above the moved one still has a page to read', async () => {
  await mutateCompanionWorkspace({ type: 'create', nodeId: 'shelf', kind: 'folder', parentNodeId: null, title: 'Shelf' });
  for (const [id, parentNodeId] of [['held', 'shelf'], ['later', 'shelf'], ['x', 'held'], ['y', 'held']] as const) {
    await mutateCompanionWorkspace({ type: 'create', nodeId: id, kind: 'topic', parentNodeId, title: id });
    // Only topics with text take part in Sequential Reading.
    const source = await readCompanionContentSource(id);
    await saveCompanionContentEdit({ nodeId: id, baseVersionId: source.versionId, versionId: `text-${id}`, content: 'text', updatedAt: AT });
  }
  seed(['shelf'], { held: 'done', x: 'done', y: 'active', later: 'locked' });
  const later = () => library.database.prepare("SELECT state FROM node_reading WHERE node_id = 'later'").get();

  await mutateCompanionWorkspace({ type: 'delete', nodeId: 'x' });
  expect(later()).toEqual({ state: 'locked' });

  await mutateCompanionWorkspace({ type: 'restore', nodeId: 'x' });
  expect(later()).toEqual({ state: 'locked' });
});
