import { projectImageOnlyMarkdownLabel } from '../../../../lib/core/import/markdownImageLabel';
import { readDiveNode } from '../../../../lib/core/nodes/dive';
import type { NodeKind } from '../../../../lib/core/nodes/nodeKind';
import { nodeReadingSummary, nodeReviewSummary } from '../../../../lib/core/nodes/nodeLearningSummary';
import { readWorkspaceRecordPatch } from '../../../shared/workspaceRecordPatch';

import { UNTITLED_NODE_TITLE } from './deriveNodeTitle';
import type {
  Node,
  NodeAnchorLink,
  NodeSpecialKind
} from './nodeTypes';
import { hasNodeContent, hasNodeReveal } from './nodeTypes';
import {
  isWorkspaceListReadingEqual, isWorkspaceListReviewEqual,
  projectWorkspaceListReading, projectWorkspaceListReview,
  type WorkspaceListReading, type WorkspaceListReview
} from './workspaceListNodeLearning';
export {
  compareWorkspaceListNodeDateDesc,
  getWorkspaceListNodeAuthor,
  getWorkspaceListNodeDateLabel,
  getWorkspaceListNodeLastOpenedLabel,
  getWorkspaceListNodeOpening,
  getWorkspaceListNodeSummary,
  WORKSPACE_LIST_DATE_FALLBACK,
  WORKSPACE_LIST_OPENING_FALLBACK,
  WORKSPACE_LIST_SUMMARY_FALLBACK
} from './workspaceListNodeMetadata';

export interface WorkspaceListNode {
  anchorLink?: NodeAnchorLink | null;
  createdAt: string;
  desiredRetention?: number | null;
  enableShortTerm?: boolean | null;
  sequentialReadingEnabled?: boolean | null;
  shelvedAt?: string | null;
  manualChildOrder?: string[] | null;
  hasContent: boolean;
  hasReveal: boolean;
  id: string;
  kind?: NodeKind;
  isDive?: boolean;
  parentNodeId: string | null;
  priority?: number | null;
  enforcePriority?: boolean | null;
  reading?: WorkspaceListReading | null;
  review: WorkspaceListReview | null;
  specialKind?: NodeSpecialKind;
  title: string;
  updatedAt: string;
}

export type WorkspaceListNodesById = Record<string, WorkspaceListNode | undefined>;

const projectionSources = new WeakMap<WorkspaceListNodesById, Record<string, Node | undefined>>();

function resolveWorkspaceListNodeTitle(node: Node) {
  if (node.anchorLink?.kind !== 'highlight' || node.title !== UNTITLED_NODE_TITLE) {
    return node.title;
  }
  return projectImageOnlyMarkdownLabel(node.content) || node.title;
}

export function toWorkspaceListNode(node: Node): WorkspaceListNode {
  return {
    anchorLink: node.anchorLink ?? null,
    createdAt: node.createdAt,
    desiredRetention: node.desiredRetention ?? null,
    enableShortTerm: node.enableShortTerm ?? null,
    sequentialReadingEnabled: node.sequentialReadingEnabled ?? null,
    shelvedAt: node.shelvedAt ?? null,
    manualChildOrder: node.manualChildOrder ?? null,
    hasContent: hasNodeContent(node),
    hasReveal: hasNodeReveal(node),
    id: node.id,
    kind: node.kind,
    ...(readDiveNode(node) ? { isDive: true } : {}),
    parentNodeId: node.parentNodeId,
    priority: node.priority ?? null,
    enforcePriority: node.enforcePriority === true,
    reading: projectWorkspaceListReading(nodeReadingSummary(node)),
    review: projectWorkspaceListReview(nodeReviewSummary(node)),
    ...(node.specialKind ? { specialKind: node.specialKind } : {}),
    title: resolveWorkspaceListNodeTitle(node),
    updatedAt: node.updatedAt
  };
}

export function toWorkspaceListNodesById(
  nodesById: Record<string, Node | undefined>
): WorkspaceListNodesById {
  return Object.fromEntries(
    Object.entries(nodesById).map(([nodeId, node]) => [
      nodeId,
      node ? toWorkspaceListNode(node) : undefined
    ])
  );
}

export function getWorkspaceListStructureSource(nodes: WorkspaceListNodesById):
  Record<string, { id: string; parentNodeId: string | null; kind?: string } | undefined> {
  return projectionSources.get(nodes) ?? nodes;
}

function isWorkspaceListProjectionReusable(
  projectedNode: WorkspaceListNode | undefined,
  sourceNode: Node | undefined
) {
  if (!projectedNode || !sourceNode) {
    return projectedNode === undefined && sourceNode === undefined;
  }

  return (
    projectedNode.anchorLink === (sourceNode.anchorLink ?? null) &&
    projectedNode.createdAt === sourceNode.createdAt &&
    projectedNode.desiredRetention === (sourceNode.desiredRetention ?? null) &&
    projectedNode.enableShortTerm === (sourceNode.enableShortTerm ?? null) &&
    projectedNode.sequentialReadingEnabled === (sourceNode.sequentialReadingEnabled ?? null) &&
    projectedNode.shelvedAt === (sourceNode.shelvedAt ?? null) &&
    projectedNode.manualChildOrder === (sourceNode.manualChildOrder ?? null) &&
    projectedNode.hasContent === hasNodeContent(sourceNode) &&
    projectedNode.hasReveal === hasNodeReveal(sourceNode) &&
    projectedNode.id === sourceNode.id &&
    projectedNode.kind === sourceNode.kind &&
    Boolean(projectedNode.isDive) === Boolean(readDiveNode(sourceNode)) &&
    projectedNode.parentNodeId === sourceNode.parentNodeId &&
    projectedNode.priority === (sourceNode.priority ?? null) &&
    projectedNode.enforcePriority === (sourceNode.enforcePriority === true) &&
    isWorkspaceListReadingEqual(projectedNode.reading, nodeReadingSummary(sourceNode)) &&
    isWorkspaceListReviewEqual(projectedNode.review, nodeReviewSummary(sourceNode)) &&
    projectedNode.specialKind === sourceNode.specialKind &&
    projectedNode.title === resolveWorkspaceListNodeTitle(sourceNode) &&
    projectedNode.updatedAt === sourceNode.updatedAt
  );
}

export function projectWorkspaceListNodesById(
  nodesById: Record<string, Node | undefined>,
  previousProjection?: WorkspaceListNodesById
): WorkspaceListNodesById {
  const previous = previousProjection ?? {};
  const previousSource = projectionSources.get(previous);
  const changedNodeIds = previousSource
    ? readWorkspaceRecordPatch(nodesById, previousSource)
    : null;
  if (changedNodeIds) {
    let nextProjection = previous;
    changedNodeIds.forEach((nodeId) => {
      const node = nodesById[nodeId];
      const previousNode = previous[nodeId];
      if (isWorkspaceListProjectionReusable(previousNode, node)) return;
      if (nextProjection === previous) nextProjection = { ...previous };
      nextProjection[nodeId] = node ? toWorkspaceListNode(node) : undefined;
    });
    projectionSources.set(nextProjection, nodesById);
    return nextProjection;
  }
  let changed = Object.keys(previous).length !== Object.keys(nodesById).length;
  const nextProjection: WorkspaceListNodesById = {};

  for (const [nodeId, node] of Object.entries(nodesById)) {
    const previousNode = previous[nodeId];
    if (isWorkspaceListProjectionReusable(previousNode, node)) {
      nextProjection[nodeId] = previousNode;
      continue;
    }

    nextProjection[nodeId] = node ? toWorkspaceListNode(node) : undefined;
    changed = true;
  }

  const result = changed ? nextProjection : previous;
  projectionSources.set(result, nodesById);
  return result;
}

export type WorkspaceListReviewItemKind = 'none' | 'reading' | 'fsrs';

function resolveFormalReviewItemKind(kind: NodeKind | null | undefined): WorkspaceListReviewItemKind | null {
  if (kind === 'folder') {
    return 'none';
  }
  if (kind === 'topic') {
    return 'reading';
  }
  if (kind === 'item') {
    return 'fsrs';
  }
  return null;
}

type ReviewItemKindNode = {
  anchorLink?: { kind: string } | null | undefined;
  hasReveal?: boolean | undefined;
  kind?: WorkspaceListNode['kind'] | undefined;
  review?: object | null | undefined;
};

export function getWorkspaceListReviewItemKind(
  node: ReviewItemKindNode | null | undefined
): WorkspaceListReviewItemKind {
  if (!node) {
    return 'none';
  }
  const formalReviewItemKind = resolveFormalReviewItemKind(node.kind);
  if (formalReviewItemKind) {
    return formalReviewItemKind;
  }
  if (node.review) {
    return 'fsrs';
  }
  if (node.anchorLink?.kind === 'cloze') {
    return 'fsrs';
  }
  if (node.hasReveal) {
    return 'fsrs';
  }
  return 'reading';
}

export function isFsrsWorkspaceListNode(node: ReviewItemKindNode | null | undefined) {
  return getWorkspaceListReviewItemKind(node) === 'fsrs';
}

export function isInactiveWorkspaceListReadingTopic(node: WorkspaceListNode | null | undefined) {
  return Boolean(node?.kind === 'topic' && (node.reading?.state === 'dismissed' || node.shelvedAt));
}

export type TopicFocusNode = Pick<WorkspaceListNode, 'id' | 'kind' | 'parentNodeId' | 'reading' | 'shelvedAt'>;

type ShelvedNode = Pick<Node, 'id' | 'kind' | 'parentNodeId' | 'shelvedAt'> | Omit<TopicFocusNode, 'reading'>;

export function hasShelvedWorkspaceListTopicAncestor(
  node: ShelvedNode | null | undefined,
  nodesById: Record<string, ShelvedNode | undefined>
) {
  if (node?.kind !== 'topic') {
    return false;
  }
  const visitedNodeIds = new Set<string>();
  let currentNode: ShelvedNode | undefined = node;
  while (currentNode && !visitedNodeIds.has(currentNode.id)) {
    if (currentNode.kind === 'topic' && currentNode.shelvedAt) {
      return true;
    }
    visitedNodeIds.add(currentNode.id);
    currentNode = currentNode.parentNodeId ? nodesById[currentNode.parentNodeId] : undefined;
  }
  return false;
}

export function isVisuallyInactiveWorkspaceListReadingTopic(
  node: TopicFocusNode | null | undefined,
  nodesById: Record<string, TopicFocusNode | undefined>
) {
  return Boolean(node?.kind === 'topic' && (node.reading?.state === 'dismissed' || hasShelvedWorkspaceListTopicAncestor(node, nodesById)));
}
