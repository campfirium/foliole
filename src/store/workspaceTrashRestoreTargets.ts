import {
  applyTrashRestorePlacement,
  collectTrashRestoreIds
} from '../features/nodes/model/trashRestorePlan';

import type { WorkspaceState } from './workspaceStoreTypes';

type TrashState = Pick<WorkspaceState, 'nodesById' | 'trashedNodeDeletedAtById' | 'trashedNodeIds'>;

/** What restoring a node brings back: the node, what was deleted together with it, and its trashed ancestors. */
export function collectWorkspaceRestoreIds(state: TrashState, nodeId: string) {
  const nodes = withDeletionTimes(state);
  return applyTrashRestorePlacement(nodes, collectTrashRestoreIds(nodes, [nodeId]), 'path').map(node => node.id);
}

/** Nodes loaded without their own deletion time only have it in the Trash lists. */
function withDeletionTimes(state: TrashState) {
  const missing = state.trashedNodeIds.filter(id => state.nodesById[id]?.deletedAt === undefined && state.nodesById[id]);
  if (!missing.length) return state.nodesById;
  const nodes = { ...state.nodesById };
  for (const id of missing) nodes[id] = { ...nodes[id]!, deletedAt: state.trashedNodeDeletedAtById[id] ?? 'unknown' };
  return nodes;
}
