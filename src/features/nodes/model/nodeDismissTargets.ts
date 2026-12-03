import { prepareWorkspaceNodeChildrenIndex } from './workspaceNodeChildrenIndex';

export type NodeDismissTargets = string[] | { topicRootId: string };
type TopicStructure = Record<string, { id: string; parentNodeId: string | null; kind?: string } | undefined>;

/** The outermost topic a node belongs to, such as the book of a chapter or extract; null outside any topic. */
export function findEntireTopicRootId(nodeId: string, nodes: TopicStructure) {
  let rootId: string | null = null;
  const visited = new Set<string>();
  for (let node = nodes[nodeId]; node && !visited.has(node.id); node = node.parentNodeId ? nodes[node.parentNodeId] : undefined) {
    visited.add(node.id);
    if (node.kind === 'topic') rootId = node.id;
  }
  return rootId;
}

export function collectTopicDismissIds(rootNodeId: string, nodes: TopicStructure) {
  if (nodes[rootNodeId]?.kind !== 'topic') return [];
  const index = prepareWorkspaceNodeChildrenIndex(nodes);
  const ids = [rootNodeId];
  for (let cursor = 0; cursor < ids.length; cursor++) {
    const id = ids[cursor];
    if (!id) continue;
    for (const child of index.children.get(id) ?? []) ids.push(child.id);
  }
  return ids;
}
