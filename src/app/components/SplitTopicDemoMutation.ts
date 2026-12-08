import { relocateSplitTopicAnchor } from '../../../lib/core/database/splitTopicAnchorMigration';
import { buildSplitTopicParts } from '../../../lib/core/nodes/splitTopicModel';
import type { NativeNodeMutationPatchResult, NativeSplitTopicPreview, NativeSplitTopicSourceChanged } from '../../../lib/platform/nativeNodeMutationContract';
import type { Node } from '../../features/nodes/model/nodeTypes';
import type { SaveSplitTopicWorkspaceMutationArgs } from '../../shared/platform/workspaceRuntimeNodeMutationsNow';
import { createWorkspaceRuntimeNodeSnapshot } from '../../shared/platform/workspaceRuntimeNodeRepository';
import { useWorkspaceStore } from '../../store/workspaceStore';

// The web Demo has no database: it splits a topic in the in-memory workspace, which the Demo already saves locally.

function demoRevision(nodesById: Record<string, Node>, source: Node) {
  const anchoredChildren = Object.values(nodesById)
    .filter((node) => node.parentNodeId === source.id && !node.deletedAt && node.anchorLink)
    .map((node) => `${node.id}@${node.updatedAt}`).sort();
  return JSON.stringify([source.id, source.parentNodeId, source.updatedAt, source.content.length, anchoredChildren]);
}

function readLiveTopic(nodesById: Record<string, Node>, sourceNodeId: string) {
  const { trashedNodeIds } = useWorkspaceStore.getState();
  const source = nodesById[sourceNodeId];
  if (!source || source.kind !== 'topic' || source.deletedAt || trashedNodeIds.includes(sourceNodeId)) return null;
  return source;
}

export function loadDemoSplitTopicPreview(sourceNodeId: string): NativeSplitTopicPreview | null {
  const { nodesById } = useWorkspaceStore.getState();
  const source = readLiveTopic(nodesById, sourceNodeId);
  return source ? { content: source.content, parentNodeId: source.parentNodeId, revision: demoRevision(nodesById, source) } : null;
}

export function saveDemoSplitTopicMutation(
  args: SaveSplitTopicWorkspaceMutationArgs
): NativeNodeMutationPatchResult | NativeSplitTopicSourceChanged {
  const { nodesById } = useWorkspaceStore.getState();
  const source = readLiveTopic(nodesById, args.sourceNodeId);
  if (!source || source.parentNodeId !== args.sourceParentNodeId || demoRevision(nodesById, source) !== args.expectedSourceRevision) {
    return { status: 'source-changed', preview: loadDemoSplitTopicPreview(args.sourceNodeId) };
  }
  const generated = args.generatedNodes.map((node) => createWorkspaceRuntimeNodeSnapshot(node, args.nodeOrder.indexOf(node.id)));
  const moved = args.disposition === 'replace' ? moveAnchoredChildren(nodesById, source, args) : [];
  return {
    activeNodeId: args.activeNodeId,
    createdNodeIds: args.generatedNodes.map((node) => node.id),
    deletedNodeIds: args.disposition === 'replace' ? [args.sourceNodeId] : [],
    nodeOrder: args.nodeOrder,
    nodes: [...generated, ...moved.map((node) => createWorkspaceRuntimeNodeSnapshot(node, args.nodeOrder.indexOf(node.id)))],
    ...(moved.length ? { updatedNodeIds: moved.map((node) => node.id) } : {})
  };
}

/** Same rule as desktop: highlights and clozes follow their text to the new part; the rest stay with the source. */
function moveAnchoredChildren(
  nodesById: Record<string, Node>,
  source: Node,
  args: Extract<SaveSplitTopicWorkspaceMutationArgs, { disposition: 'replace' }>
) {
  const parts = buildSplitTopicParts({ content: source.content, ...args.splitOptions });
  if (parts.length !== args.generatedNodes.length || parts.some((part, index) => part.body !== args.generatedNodes[index]?.content)) {
    throw new Error('split topic parts do not match the source preview');
  }
  const targets = parts.map((part, index) => ({ body: part.body, nodeId: args.generatedNodes[index]!.id, sourceMap: part.sourceMap }));
  return Object.values(nodesById)
    .filter((node) => node.parentNodeId === source.id && !node.deletedAt && node.anchorLink)
    .flatMap((child) => {
      let relocated: ReturnType<typeof relocateSplitTopicAnchor>;
      try {
        relocated = relocateSplitTopicAnchor(JSON.stringify(child.anchorLink), source.content, targets);
      } catch {
        relocated = null;
      }
      if (!relocated) return [];
      const anchorLink = JSON.parse(relocated.anchorLink) as NonNullable<Node['anchorLink']>;
      return [{ node: { ...child, parentNodeId: relocated.nodeId, anchorLink, updatedAt: args.deletedAt }, sourceFrom: relocated.sourceFrom }];
    })
    .sort((left, right) => left.sourceFrom - right.sourceFrom)
    .map(({ node }) => node);
}
