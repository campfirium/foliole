import type { WorkspaceNodeSnapshot } from '../../../../../lib/core/database/workspaceSnapshotHelpers';
import { findSequentialReadingSourcesForNode } from '../../../../../lib/core/review/sequentialReadingLookup';
import { isUnavailableSequentialTopic } from '../../../../../lib/core/review/sequentialReadingSlotOccupancy';
import { isSequentialReadingSourceFolder } from '../../../../../lib/core/review/sequentialReadingSources';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { loadCompanionContentProjection } from '../sync/workspace-state/companionContentProjection';

// Every descendant of the subtree roots plus every ancestor of the subtree and path roots. Kept subtrees are
// probed in the same read: when one holds an enabled Sequential Reading source or a locked item, its nodes are
// returned as well and `probed` is 1 on every row. The probe's CROSS JOIN keeps the kept subtree as the outer
// loop; SQLite otherwise walks every node.
const WRITE_NODE_IDS_SQL = `WITH RECURSIVE descendants(id) AS (
  SELECT id FROM nodes WHERE id IN (SELECT value FROM json_each(?))
  UNION SELECT child.id FROM nodes child JOIN descendants parent ON child.parent_id = parent.id
), ancestors(id, parent_id) AS (
  SELECT id, parent_id FROM nodes WHERE id IN (SELECT value FROM json_each(?))
  UNION SELECT above.id, above.parent_id FROM nodes above JOIN ancestors below ON above.id = below.parent_id
), kept(id) AS (
  SELECT id FROM nodes WHERE id IN (SELECT value FROM json_each(?))
  UNION SELECT child.id FROM nodes child JOIN kept parent ON child.parent_id = parent.id
), probe(found) AS (
  SELECT EXISTS (SELECT 1 FROM kept d CROSS JOIN nodes n ON n.id = d.id LEFT JOIN node_reading r ON r.node_id = d.id
    WHERE n.sequential_reading_enabled = 1 OR r.state = 'locked')
) SELECT id, (SELECT found FROM probe) AS probed FROM descendants
  UNION SELECT id, (SELECT found FROM probe) FROM ancestors
  UNION SELECT id, 1 FROM kept WHERE (SELECT found FROM probe) = 1`;

type WriteNodes = Record<string, WorkspaceNodeSnapshot>;
// `host` is the Companion Host when the caller has read it; `attachments: false` skips attachments nobody reads.
type ProjectionOptions = { host?: string | undefined; attachments?: boolean };

async function loadSubtreesAndAncestors(db: DbPort, rootIds: readonly string[], ancestorIds: readonly string[],
  read: ProjectionOptions, probeIds: readonly string[] = []) {
  const rows = await db.query(WRITE_NODE_IDS_SQL, [JSON.stringify(rootIds), JSON.stringify(ancestorIds), JSON.stringify(probeIds)]);
  const ids = [...new Set(rows.flatMap(row => typeof row.id === 'string' ? [row.id] : []))];
  const nodes: WriteNodes = await loadCompanionContentProjection(db, ids, true, read.host, read.attachments ?? true);
  return { nodes, probed: rows.some(row => Number(row.probed) === 1) };
}

/**
 * The enabled Sequential Reading folders on the ancestor chains of `ids` (each id included), or null when an enabled
 * topic is on a chain and the caller cannot derive the order a topic source plans from (`topicSources`).
 */
function enabledSourceFolders(nodes: WriteNodes, ids: readonly string[], topicSources: boolean) {
  const sources = new Set<string>();
  for (const id of ids) {
    const visited = new Set<string>();
    for (let node = nodes[id]; node && !visited.has(node.id); node = node.parentNodeId ? nodes[node.parentNodeId] : undefined) {
      visited.add(node.id);
      if (node.sequentialReadingEnabled !== true) continue;
      if (node.kind === 'topic' && !topicSources) return null;
      if (isSequentialReadingSourceFolder(node)) sources.add(node.id);
    }
  }
  return [...sources];
}

/** Whether `id` is one of `tops` or below one. */
function isAtOrBelow(nodes: WriteNodes, tops: readonly string[], id: string) {
  const visited = new Set<string>();
  for (let node = nodes[id]; node && !visited.has(node.id); node = node.parentNodeId ? nodes[node.parentNodeId] : undefined) {
    if (tops.includes(node.id)) return true;
    visited.add(node.id);
  }
  return false;
}

/** The enabled topics that are the Sequential Reading source of one of `ids`. */
export function companionTopicSourceIds(nodes: WriteNodes, ids: readonly string[]) {
  return [...new Set(ids.flatMap(id => [...findSequentialReadingSourcesForNode(id, nodes)]))]
    .filter(id => nodes[id]?.kind === 'topic');
}

/**
 * Reads the nodes a single-node write consumes instead of the whole library: the subtrees it changes,
 * their ancestors and the ancestors of `pathIds` (such as a move target). Siblings are never read, so the cost
 * does not grow with the size of the folders on the way. A node in `keptIds` keeps its subtree as it is (a move
 * or a shelve), so its subtree is read only when probing it finds an enabled source or a locked item.
 * With `sequentialReading`, it also reads what maintaining an enabled Sequential Reading folder on those chains needs:
 * the folder's children, whose order is the folder's own, and the subtree of each child topic that is done or dismissed,
 * which still holds the folder's slot while an item below it can be read, including a child that is above a changed node. A shelved child never holds the slot.
 * With `topicSources`, an enabled topic source of a root is read with its whole subtree instead of returning null;
 * the caller must then plan from `deriveCompanionTrashWriteOrder`.
 * Returns null when the caller needs the whole library.
 */
export async function loadCompanionWriteNodes(db: DbPort, rootIds: readonly string[],
  options: { sequentialReading: boolean; topicSources?: boolean; pathIds?: readonly (string | null)[];
    keptIds?: readonly string[] } & ProjectionOptions): Promise<WriteNodes | null> {
  // A kept subtree is read only when Sequential Reading maintenance may consume it: an enabled source or a
  // locked item inside it. The probe and the read are one statement; a probed subtree is read with the roots.
  const keptIds = options.keptIds ?? [];
  const paths = [...keptIds, ...(options.pathIds ?? []).filter((id): id is string => id !== null)];
  const read = await loadSubtreesAndAncestors(db, rootIds, [...rootIds, ...paths], options,
    options.sequentialReading ? keptIds : []);
  const { nodes, probed } = read;
  const roots = probed ? [...rootIds, ...keptIds] : rootIds;
  const kept = probed ? [] : keptIds;
  if ([...roots, ...kept].some(id => !nodes[id])) return null;
  if (!options.sequentialReading) return nodes;
  const sources = enabledSourceFolders(nodes, [...rootIds, ...paths], options.topicSources === true);
  if (!sources) return null;
  const topics = options.topicSources ? companionTopicSourceIds(nodes, rootIds).filter(id => !rootIds.includes(id)) : [];
  const sourced = topics.length ? (await loadSubtreesAndAncestors(db, topics, [], options)).nodes : {};
  if (!sources.length) return { ...sourced, ...nodes };
  // The content projection of the sources also projects their children.
  const children: WriteNodes = await loadCompanionContentProjection(db, sources, false, options.host, options.attachments ?? true);
  // Only the subtrees of `roots` are read so far. A done topic of a source holds its slot through the rest of its
  // subtree, also when it sits above a changed node.
  const holders = Object.values(children).filter(node => node.parentNodeId !== null && sources.includes(node.parentNodeId) &&
    node.kind === 'topic' && !node.shelvedAt && isUnavailableSequentialTopic(node) && !isAtOrBelow(nodes, roots, node.id)).map(node => node.id);
  // A kept subtree may change which topic holds a slot: a done topic by moving into a source or leaving the shelf,
  // and any subtree by moving below a done topic.
  const belowHolder = (options.pathIds ?? []).some(id => id !== null && isAtOrBelow(nodes, holders, id));
  const joining = kept.filter(id => belowHolder ||
    (nodes[id]?.kind === 'topic' && isUnavailableSequentialTopic({ ...nodes[id], shelvedAt: null })));
  const unread = [...new Set([...holders, ...joining])];
  const held = unread.length ? (await loadSubtreesAndAncestors(db, unread, [], options)).nodes : {};
  return { ...sourced, ...held, ...children, ...nodes };
}

/**
 * The visible library order restricted to nodes read by `loadCompanionWriteNodes`: a node is listed only when its
 * whole ancestor chain is read and none of it is in Trash, as in the visible order. Parents precede their children;
 * Sequential Reading maintenance reads only membership from it for a folder source.
 */
export function companionWriteNodeOrder(nodes: WriteNodes) {
  const visible = new Map<string, boolean>();
  const isVisible = (id: string): boolean => {
    const known = visible.get(id);
    if (known !== undefined) return known;
    visible.set(id, false);
    const node = nodes[id];
    const result = Boolean(node && !node.deletedAt && (node.parentNodeId === null || isVisible(node.parentNodeId)));
    visible.set(id, result);
    return result;
  };
  const depth = (id: string) => { let count = 0; for (let node = nodes[id]; node?.parentNodeId; node = nodes[node.parentNodeId]) count += 1; return count; };
  return Object.keys(nodes).filter(isVisible).map(id => ({ id, depth: depth(id) }))
    .sort((left, right) => left.depth - right.depth || left.id.localeCompare(right.id)).map(entry => entry.id);
}
