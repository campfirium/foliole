import {
  resolveRestoreNodeCandidates,
  type RestoreNodeCandidate,
  type RestoreNodeConflict
} from '../../lib/core/database/nodeRestoreConflicts';
import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { normalizeWorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshotContract';
import type { WorkspaceNodeSnapshot } from '../../lib/core/database/workspaceSnapshotHelpers';
import {
  applyTrashRestorePlacement, collectTrashRestoreIds, withoutSkippedBranches, type TrashRestorePlacement
} from '../features/nodes/model/trashRestorePlan';
import { restoreCompanionBatchFromTrash } from '../shared/platform/companion/runtime/companionWorkspaceBatchRestore';
import { applyCompanionTrashRestoreNodeVersions } from '../shared/platform/companionSyncObjects';
import { isAvailableNativeCompanionRuntime } from '../shared/platform/companionWorkspaceRuntimeRepository';
import {
  isCanonicalTrashedNodeId,
  selectCanonicalTrashedNodeDeletedAtById,
  selectCanonicalTrashedNodeIds,
  selectCanonicalVisibleNodeIds
} from '../shared/workspaceCanonicalSelectors';

import {
  toCompanionNativeNodeVersion
} from './companionAnnotationNodeVersion';

interface RestoreCompanionTrashNodeArgs {
  deviceId: string;
  nodeId: string;
  now?: string;
  placement?: TrashRestorePlacement | undefined;
  snapshot: WorkspaceSnapshot | null;
  versionId?: string;
}

function toRestoreCandidate(node: WorkspaceNodeSnapshot): RestoreNodeCandidate {
  return {
    createdAt: node.createdAt,
    deletedAt: node.deletedAt ?? null,
    id: node.id,
    importContentFingerprint: node.importContentFingerprint ?? null,
    importSourceFingerprint: node.importSourceFingerprint ?? null
  };
}

interface RestoredTrashNodes {
  restored: WorkspaceNodeSnapshot[];
  skippedConflicts: RestoreNodeConflict[];
}

/** Without a native library the published snapshot is the only source, and the write goes out as node versions. */
async function restoreFromSnapshot(args: RestoreCompanionTrashNodeArgs, source: WorkspaceSnapshot, snapshot: WorkspaceSnapshot): Promise<RestoredTrashNodes> {
  const ids = collectTrashRestoreIds(source.nodesById, [args.nodeId]).filter(id => isCanonicalTrashedNodeId(snapshot, id));
  const { skippedConflicts } = resolveRestoreNodeCandidates(ids, Object.values(snapshot.nodesById).map(toRestoreCandidate));
  const restoredIds = withoutSkippedBranches(snapshot.nodesById, ids, skippedConflicts.map(conflict => conflict.trashNodeId));
  const updatedAt = args.now ?? new Date().toISOString();
  const restored = applyTrashRestorePlacement(snapshot.nodesById, restoredIds, args.placement ?? 'path')
    .map(node => ({ ...node, updatedAt }));
  await applyCompanionTrashRestoreNodeVersions(await Promise.all(restored.map(node => {
    if (!node.currentVersionId) throw new Error('Trash restore requires a synced base version.');
    return toCompanionNativeNodeVersion(node, args.deviceId, node.id === args.nodeId ? args.versionId : undefined);
  })));
  return { restored, skippedConflicts };
}

export async function restoreCompanionTrashNode(args: RestoreCompanionTrashNodeArgs) {
  const source = args.snapshot;
  const snapshot = source ? normalizeWorkspaceSnapshot(source) : null;
  const node = snapshot?.nodesById[args.nodeId];
  if (!source || !snapshot || !node || !isCanonicalTrashedNodeId(snapshot, args.nodeId)) {
    return null;
  }
  const native = isAvailableNativeCompanionRuntime();
  const { restored, skippedConflicts } = native
    ? await restoreCompanionBatchFromTrash([{ id: args.nodeId }], { placement: args.placement ?? 'path',
      expected: snapshot.nodesById, now: args.now, versionId: args.versionId })
    : await restoreFromSnapshot(args, source, snapshot);
  const restoredIds = new Set(restored.map(entry => entry.id));
  const nextNodesById = { ...snapshot.nodesById, ...Object.fromEntries(restored.map(entry => [entry.id, entry])) };
  const nextSource = {
    ...snapshot,
    nodeOrder: [...snapshot.nodeOrder, ...[...restoredIds].filter(id => !snapshot.nodeOrder.includes(id))],
    nodesById: nextNodesById
  };
  const targetNodeId = skippedConflicts[0]?.liveNodeId ?? args.nodeId;
  return {
    nodeId: targetNodeId,
    // A native restore published the nodes it changed, so the refresh merges them instead of rereading the library.
    ...(native ? { published: true as const } : {}),
    snapshot: {
      ...snapshot,
      activeNodeId: targetNodeId,
      nodeOrder: selectCanonicalVisibleNodeIds(nextSource),
      nodesById: nextNodesById,
      trashedNodeDeletedAtById: selectCanonicalTrashedNodeDeletedAtById(nextSource),
      trashedNodeIds: selectCanonicalTrashedNodeIds(nextSource).filter((nodeId) => !restoredIds.has(nodeId))
    }
  };
}
