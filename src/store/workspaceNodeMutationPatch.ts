import { replaceTopicCollection } from '../../lib/core/nodes/topicCollectionsFrontmatter';
import type { Node, NodeAnchorLink } from '../features/nodes/model/nodeTypes';
import type {
  WorkspaceNodeMutationPatchResult,
  WorkspaceRuntimeNodeSnapshot
} from '../shared/platform/workspaceRuntimeTypes';

import { acknowledgeCreatedContentVersion } from './workspaceContentEditAcknowledgements';
import { shouldKeepLocalNodeContent, hasUnconfirmedNodeReveal } from './workspaceNodeContentVersionGuard';
import type { WorkspaceState } from './workspaceStore';
import { restoreStructureParentOrders } from './workspaceStructureParentOrders';

type WorkspacePatch = Partial<Pick<WorkspaceState, 'activeNodeId' | 'nodeOrder' | 'nodesById'>>;

function nodeFromSnapshot(snapshot: WorkspaceRuntimeNodeSnapshot, current?: Node): Node {
  // A result that does not report the YAML field leaves the loaded one in place.
  const frontmatter = snapshot.frontmatter !== undefined ? snapshot.frontmatter : current?.frontmatter;
  return {
    ...(frontmatter !== undefined ? { frontmatter } : {}),
    id: snapshot.nodeId,
    currentVersionId: snapshot.currentVersionId ?? current?.currentVersionId ?? null,
    parentNodeId: snapshot.parentNodeId,
    kind: snapshot.kind,
    ...(current?.specialKind ? { specialKind: current.specialKind } : {}),
    priority: snapshot.priority ?? null,
    enforcePriority: snapshot.enforcePriority === true,
    desiredRetention: snapshot.desiredRetention ?? null,
    enableShortTerm: snapshot.enableShortTerm ?? null,
    sequentialReadingEnabled: snapshot.sequentialReadingEnabled ?? null,
    shelvedAt: snapshot.shelvedAt ?? null,
    manualChildOrder: snapshot.kind === 'folder' ? snapshot.manualChildOrder ?? null : null,
    title: snapshot.title,
    isTitleManual: snapshot.isTitleManual,
    hideTitleHeading: snapshot.hideTitleHeading ?? false,
    hasContent: snapshot.content.trim().length > 0,
    hasReveal: snapshot.reveal !== null,
    content: snapshot.content,
    virtualFilter: snapshot.virtualFilter ?? null,
    reveal: snapshot.reveal,
    anchorLink: snapshot.anchorLink as NodeAnchorLink | null,
    imageRegions: snapshot.imageRegions as Node['imageRegions'] ?? null,
    ...(current?.learningSummary ? { learningSummary: current.learningSummary } : {}),
    ...(snapshot.reading !== undefined ? { reading: snapshot.reading } : {}),
    ...(snapshot.review !== undefined ? { review: snapshot.review } : {}),
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt
  };
}

function mergeRuntimeNodePatch(current: Node | undefined, next: Node): Node {
  if (current && hasUnconfirmedNodeReveal(current.id)) next = { ...next, reveal: current.reveal, hasReveal: current.hasReveal ?? current.reveal !== null };
  if (!current) {
    return next;
  }
  if (next.updatedAt < current.updatedAt) {
    return current;
  }
  if (current.content.trim().length > 0 && next.content.trim().length === 0) {
    return {
      ...next,
      content: current.content,
      hasContent: true
    };
  }
  if (!shouldKeepLocalNodeContent({
    currentUpdatedAt: current.updatedAt,
    incomingUpdatedAt: next.updatedAt,
    nodeId: next.id
  })) {
    return next;
  }
  // Property edits share the content version, so an unsaved one is kept with the body.
  return {
    ...next,
    ...(current.frontmatter !== undefined ? { frontmatter: current.frontmatter } : {}),
    content: current.content,
    hasContent: current.hasContent ?? current.content.trim().length > 0
  };
}

function mergeNodeWithLocalUserFields(runtimeNode: Node | undefined, localNode: Node): Node {
  if (!runtimeNode) {
    return localNode;
  }
  const title = localNode.isTitleManual || runtimeNode.title.trim().length === 0
    ? localNode.title
    : runtimeNode.title;
  const merged = {
    ...runtimeNode,
    ...(localNode.specialKind ? { specialKind: localNode.specialKind } : {}),
    title,
    isTitleManual: localNode.isTitleManual ?? runtimeNode.isTitleManual ?? false,
    content: localNode.content,
    reveal: localNode.reveal,
    anchorLink: localNode.anchorLink ?? null,
    imageRegions: localNode.imageRegions ?? null
  };
  return {
    ...merged,
    hasContent: merged.content.trim().length > 0 || localNode.hasContent === true,
    hasReveal: merged.reveal !== null || localNode.hasReveal === true
  };
}

function mergeNodesByIdWithLocalUserFields(
  runtimeNodesById: WorkspaceState['nodesById'] | undefined,
  localNodesById: WorkspaceState['nodesById'] | undefined,
  nodeIds: ReadonlySet<string>
) {
  const nextNodesById = { ...runtimeNodesById };
  if (!localNodesById) {
    return nextNodesById;
  }
  for (const nodeId of nodeIds) {
    const localNode = localNodesById[nodeId];
    if (localNode) {
      nextNodesById[nodeId] = mergeNodeWithLocalUserFields(nextNodesById[nodeId], localNode);
    }
  }
  return nextNodesById;
}

function resolveNodeOrder(
  state: Pick<WorkspaceState, 'nodesById'> & Partial<Pick<WorkspaceState, 'nodeOrder'>>,
  result: WorkspaceNodeMutationPatchResult,
  nodesById: WorkspaceState['nodesById']
) {
  const nodeOrder = result.nodeOrder ?? state.nodeOrder;
  if (!result.childOrders) return result.nodeOrder ? [...result.nodeOrder] : undefined;
  return restoreStructureParentOrders({ nodeOrder: nodeOrder ?? [], nodesById }, result.childOrders);
}

export function createWorkspaceNodeMutationPatch(
  state: Pick<WorkspaceState, 'nodesById'> & Partial<Pick<WorkspaceState, 'nodeOrder'>>,
  result: WorkspaceNodeMutationPatchResult
): WorkspacePatch {
  const nextNodesById = { ...state.nodesById };
  for (const snapshot of result.nodes) {
    const nextNode = nodeFromSnapshot(snapshot, state.nodesById[snapshot.nodeId]);
    nextNodesById[nextNode.id] = mergeRuntimeNodePatch(nextNodesById[nextNode.id], nextNode);
  }
  for (const rename of result.collectionRenames ?? []) {
    for (const nodeId of rename.nodeIds) {
      const current = state.nodesById[nodeId];
      const incoming = nextNodesById[nodeId];
      // Only a loaded field can hold unsaved edits; an unloaded node takes the database's field as reported.
      if (typeof current?.frontmatter !== 'string' || !incoming) continue;
      try {
        nextNodesById[nodeId] = {
          ...incoming,
          frontmatter: replaceTopicCollection(current.frontmatter, rename.from, rename.to) || null
        };
      } catch {
        // The database transaction already validated persisted YAML; keep its authoritative snapshot.
      }
    }
  }
  for (const update of result.anchorUpdates ?? []) {
    const current = nextNodesById[update.nodeId];
    if (current && update.updatedAt >= current.updatedAt) {
      nextNodesById[update.nodeId] = {
        ...current,
        anchorLink: update.anchorLink as NodeAnchorLink,
        imageRegions: update.imageRegions as Node['imageRegions'] ?? null,
        updatedAt: update.updatedAt
      };
    }
  }
  const nodeOrder = resolveNodeOrder(state, result, nextNodesById);
  return {
    ...(result.activeNodeId !== undefined ? { activeNodeId: result.activeNodeId } : {}),
    ...(nodeOrder ? { nodeOrder } : {}),
    nodesById: nextNodesById
  };
}

export function createWorkspaceNodeCreateAckPatch(
  state: Pick<WorkspaceState, 'nodesById'>,
  result: WorkspaceNodeMutationPatchResult,
  requestedNodeIds: string[]
): WorkspacePatch & Partial<WorkspaceState> {
  const acknowledgedNodeIds = new Set(result.createdNodeIds ?? []);
  const createdNodeIds = new Set(requestedNodeIds.filter((nodeId) => acknowledgedNodeIds.has(nodeId)));
  for (const node of result.nodes) {
    if (createdNodeIds.has(node.nodeId) && node.currentVersionId) {
      acknowledgeCreatedContentVersion(node.nodeId, node.currentVersionId);
    }
  }
  const runtimePatch = createWorkspaceNodeMutationPatch(state, {
    createdNodeIds: [...createdNodeIds],
    nodes: result.nodes.filter((node) => createdNodeIds.has(node.nodeId))
  });
  return {
    nodesById: mergeNodesByIdWithLocalUserFields(
      runtimePatch.nodesById,
      state.nodesById,
      createdNodeIds
    )
  };
}

export function didRuntimeConfirmNodeCreation(
  result: WorkspaceNodeMutationPatchResult | null,
  nodeId: string
) {
  return result?.createdNodeIds?.includes(nodeId) === true;
}
