import { applySequentialReadingStates } from '../../lib/core/review/sequentialReading';
import { planSequentialReadingAdvanceStates } from '../../lib/core/review/sequentialReadingAdvanceStates';
import { collectSequentialDerivedTopicIds } from '../../lib/core/review/sequentialReadingSourceOrder';
import { hasNodeContent, type Node } from '../features/nodes/model/nodeTypes';
import { isProtectedRootNode } from '../features/nodes/model/specialNodes';
import { isReadingReviewItemNode } from '../features/review/model/reviewItemKind';
import { getCurrentReviewSchedulerSettings } from '../features/settings/model/reviewSchedulerSettings';

import { buildDismissedReadingProfile } from './workspaceReviewReading';
import type { WorkspaceState } from './workspaceStore';

export interface WorkspaceDismissReadingChange {
  afterReading: Node['reading'];
  beforeReading: Node['reading'];
  nodeId: string;
}

type DismissState = Pick<WorkspaceState, 'nodesById' | 'nodeOrder'> & Partial<Pick<WorkspaceState, 'trashedNodeIds'>>;
type DismissNode = Parameters<typeof hasNodeContent>[0] & Parameters<typeof isReadingReviewItemNode>[0] &
  Parameters<typeof isProtectedRootNode>[0] & { reading?: { state?: string } | null };

/** A node Dismiss takes out of learning: a reading topic with content that is not dismissed yet. */
export function canDismissWorkspaceNode(node: DismissNode | null | undefined) {
  return Boolean(node && !isProtectedRootNode(node) && hasNodeContent(node) &&
    isReadingReviewItemNode(node) && node.reading?.state !== 'dismissed');
}

/**
 * Dismisses each eligible node in turn, keeping Sequential Reading in step after every one, and returns one
 * reading change per node touched (its reading before the first change and after the last) with the final nodes.
 */
export function collectWorkspaceDismissChanges(args: { nodeIds: readonly string[]; now: string; state: DismissState }) {
  const { nodeOrder, trashedNodeIds } = args.state;
  const defaultPriority = getCurrentReviewSchedulerSettings().pushQueue.defaultPriority;
  const changesByNodeId = new Map<string, WorkspaceDismissReadingChange>();
  // One working copy and one topic list per source serve the whole batch, so its cost does not grow with
  // the number of dismissed nodes times the library: a dismissal changes reading only, never a source's topics.
  let nodesById = args.state.nodesById;
  const topicsBySource = new Map<string, readonly string[]>();
  const derivedTopicIds = (sourceNodeId: string) => {
    let topics = topicsBySource.get(sourceNodeId);
    if (!topics) {
      topics = collectSequentialDerivedTopicIds({ nodeOrder, nodesById, sourceNodeId });
      topicsBySource.set(sourceNodeId, topics);
    }
    return topics;
  };
  const record = ({ nodeId, beforeReading, afterReading }: WorkspaceDismissReadingChange) => {
    const existing = changesByNodeId.get(nodeId);
    changesByNodeId.set(nodeId, { afterReading, beforeReading: existing ? existing.beforeReading : beforeReading, nodeId });
  };
  for (const nodeId of new Set(args.nodeIds)) {
    const node = nodesById[nodeId];
    if (!node || !canDismissWorkspaceNode(node)) continue;
    const afterReading = buildDismissedReadingProfile({
      currentNodeId: nodeId, currentReading: node.reading, defaultPriority, nodesById, now: args.now
    });
    if (nodesById === args.state.nodesById) nodesById = { ...nodesById };
    nodesById[nodeId] = { ...node, reading: afterReading };
    record({ afterReading, beforeReading: node.reading, nodeId });
    const plan = planSequentialReadingAdvanceStates({ handledNodeId: nodeId, nodeOrder, nodesById, trashedNodeIds, derivedTopicIds });
    if (!plan) continue;
    for (const change of applySequentialReadingStates({ defaultPriority, nextNodesById: nodesById, now: args.now, states: plan.changes })) {
      record(change as WorkspaceDismissReadingChange);
    }
  }
  return { changes: [...changesByNodeId.values()], nodesById };
}
