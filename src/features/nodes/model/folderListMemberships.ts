import { readDiveNode, resolveDiveTopicIds } from '../../../../lib/core/nodes/dive';

import { buildNodeBreadcrumbs } from './nodeBreadcrumbs';
import type { Node } from './nodeTypes';
import { buildVirtualNodeResultIndex } from './virtualNodeDetail';
import { toWorkspaceListNode, type WorkspaceListNodesById } from './workspaceListNode';

/** Parent folder path such as `Books / Management`, or null for top-level entries. */
export function readFolderListLocation(
  node: Node,
  nodesById: Record<string, Node | undefined>
): string | null {
  const ancestors: WorkspaceListNodesById = {};
  const visited = new Set<string>();
  let cursorId = node.parentNodeId;
  while (cursorId && !visited.has(cursorId)) {
    visited.add(cursorId);
    const ancestor = nodesById[cursorId];
    if (!ancestor) break;
    ancestors[cursorId] = toWorkspaceListNode(ancestor);
    cursorId = ancestor.parentNodeId;
  }
  const items = buildNodeBreadcrumbs(node.parentNodeId, ancestors, Number.MAX_SAFE_INTEGER);
  return items.length > 0 ? items.map((item) => item.title).join(' / ') : null;
}

function appendTitle(map: Map<string, string[]>, nodeId: string, title: string) {
  const list = map.get(nodeId);
  if (list) list.push(title);
  else map.set(nodeId, [title]);
}

function finalizeTitles(map: Map<string, string[]>): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const [id, titles] of map) out.set(id, titles.join('、'));
  return out;
}

/** Computes reverse membership labels for Virtuals (indexes) and Dives for the listed nodes. */
export function countFolderListMemberships(
  listed: readonly Node[],
  nodesById: Record<string, Node | undefined>,
  trashedNodeIds: readonly string[],
  needs: { dives: boolean; virtuals: boolean }
): { dives: ReadonlyMap<string, string>; virtuals: ReadonlyMap<string, string> } {
  const wanted = new Set(listed.map((node) => node.id));
  const trashed = new Set(trashedNodeIds);
  const fullNodes: Record<string, Node> = {};
  for (const [id, node] of Object.entries(nodesById)) {
    if (node) fullNodes[id] = node;
  }
  const nodeOrder = Object.keys(fullNodes);

  const virtualTitles = new Map<string, string[]>();
  if (needs.virtuals) {
    const index = buildVirtualNodeResultIndex({ nodeOrder, nodesById: fullNodes, trashedNodeIds });
    for (const [virtualId, memberIds] of index.resultIdsByVirtualId) {
      if (trashed.has(virtualId)) continue;
      const virtualNode = fullNodes[virtualId];
      if (!virtualNode || readDiveNode(virtualNode)) continue;
      for (const memberId of memberIds) {
        if (wanted.has(memberId)) appendTitle(virtualTitles, memberId, virtualNode.title);
      }
    }
  }

  const diveTitles = new Map<string, string[]>();
  if (needs.dives) {
    const childrenByParent = new Map<string, string[]>();
    for (const nodeId of nodeOrder) {
      if (trashed.has(nodeId)) continue;
      const parentId = fullNodes[nodeId]?.parentNodeId;
      if (parentId) appendTitle(childrenByParent, parentId, nodeId);
    }
    const tree = {
      childrenOf: (id: string) => childrenByParent.get(id) ?? [],
      kindOf: (id: string) => (trashed.has(id) ? undefined : fullNodes[id]?.kind)
    };
    for (const nodeId of nodeOrder) {
      if (trashed.has(nodeId)) continue;
      const dive = readDiveNode(fullNodes[nodeId]);
      if (!dive) continue;
      for (const topicId of resolveDiveTopicIds(dive, tree)) {
        if (wanted.has(topicId)) appendTitle(diveTitles, topicId, dive.title);
      }
    }
  }

  return { dives: finalizeTitles(diveTitles), virtuals: finalizeTitles(virtualTitles) };
}
