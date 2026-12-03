import { hashAnnotationValue } from '../../lib/core/nodes/annotationHistoryFacts';
import { pushEditorOperationEntry, removeEditorOperationEntry } from '../features/editor/model/editorOperationHistory';
import { showAppRuntimeNotice } from '../shared/ui/AppRuntimeNotice';

import { createWorkspaceActionHistoryEntryId } from './workspaceActionHistoryEntry';
import { admitApplicationAction, settleApplicationAction } from './workspaceApplicationActionAdmission';
import { applyWorkspaceDeleteHistory } from './workspaceDeleteHistoryApply';
import { createWorkspaceDeleteHistoryEntry, type WorkspaceDeleteHistoryEntry } from './workspaceDeleteHistoryEntry';
import { confirmPendingEditorAnnotationEntry } from './workspaceEditorAnnotationCreationSettlement';
import { commitAnnotationRestore } from './workspaceEditorAnnotationTrash';
import type { WorkspaceRestoreHistoryEntry } from './workspaceRestoreHistory';
import type { WorkspaceState } from './workspaceStoreTypes';
import { applyWorkspaceTrashLifecycle } from './workspaceTrashLifecycle';
import { computeDeleteNodesMutation } from './workspaceTrashMutations';
import { collectWorkspaceRestoreIds } from './workspaceTrashRestoreTargets';

type Set = (patch: Partial<WorkspaceState> | ((state: WorkspaceState) => Partial<WorkspaceState> | WorkspaceState)) => void;

/** Restores one node, or with `deletedIds` everything a single deletion moved to Trash. */
export async function restoreApplicationNode(set: Set, get: () => WorkspaceState, rootNodeId: string, deletedIds?: string[]) {
  const before = get();
  const owner = before.appActionHistory.application;
  const nodeIds = deletedIds ?? collectWorkspaceRestoreIds(before, rootNodeId);
  if (!nodeIds.length || !owner) return null;
  // An annotation below a trashed topic returns with its path instead of through its own deletion record.
  const source = nodeIds[0] !== rootNodeId ? undefined : [...owner.undo, ...owner.redo].findLast(operation => operation.domain === 'editor' && operation.entry.type !== 'text.edit'
    && operation.entry.historyDeletedAt && operation.entry.annotations.some(value => value.nodeId === rootNodeId));
  const current = () => get().appActionHistory.application?.sessionId === owner.sessionId;
  if (source?.domain === 'editor' && source.entry.type !== 'text.edit') {
    const original = source.entry;
    let admissionId = '';
    set(state => {
      const history = pushEditorOperationEntry(state.editorOperationHistory, { ...original, type: 'annotation.create',
        title: 'Create Annotation', canonical: 'pending' });
      admissionId = history.application!.undo.at(-1)!.id;
      return { editorOperationHistory: history };
    });
    try {
      const restored = await commitAnnotationRestore(original, get, current);
      if (!restored) throw new Error('restore_not_committed');
      if (current()) set(state => {
        const deleted = { ...state.trashedNodeDeletedAtById };
        restored.forEach(id => delete deleted[id]);
        const nodesById = { ...state.nodesById };
        for (const parent of original.historyParents ?? []) {
          const node = nodesById[parent.nodeId];
          if (node && hashAnnotationValue(node.imageRegions) === hashAnnotationValue(parent.after)) nodesById[parent.nodeId] = { ...node, imageRegions: parent.before };
        }
        return { ...applyWorkspaceTrashLifecycle({ ...state, nodesById,
          trashedNodeIds: state.trashedNodeIds.filter(id => !restored.includes(id)),
          trashedNodeDeletedAtById: deleted }, restored, null), editorOperationHistory:
            confirmPendingEditorAnnotationEntry(state, original.nodeId, original.annotations.map(value => value.nodeId))?.history ?? state.editorOperationHistory };
      });
      return rootNodeId;
    } catch {
      if (current()) set(state => ({ editorOperationHistory: removeEditorOperationEntry(state.editorOperationHistory,
        original.nodeId, entry => entry.applicationOperationId === admissionId) }));
      showAppRuntimeNotice('The item could not be restored.', 'error');
      return null;
    }
  }
  return restoreWorkspaceNode(set, get, before, rootNodeId, nodeIds, current);
}

/** The recorded deletion limited to what is restored, which keeps saved positions and image regions. */
function narrowDeletion(entry: WorkspaceDeleteHistoryEntry, nodeIds: string[]): WorkspaceDeleteHistoryEntry | null {
  const wanted = new Set(nodeIds);
  const recorded = new Set(entry.nodeIds);
  if (!nodeIds.every(id => recorded.has(id))) return null;
  if (wanted.size === recorded.size) return entry;
  const parentIds = new Set(nodeIds.map(id => entry.parentNodeIdById[id]));
  const ownParents = <T>(parents: Record<string, T>) =>
    Object.fromEntries(Object.entries(parents).filter(([id]) => parentIds.has(id)));
  const afterParentNodesById = ownParents(entry.afterParentNodesById);
  // A parent's image regions were recorded for the whole deletion and cannot be split between its children.
  if (entry.nodeIds.some(id => !wanted.has(id) && entry.parentNodeIdById[id]! in afterParentNodesById)) return entry;
  return { ...entry, nodeIds, afterParentNodesById, beforeParentNodesById: ownParents(entry.beforeParentNodesById),
    parentOrders: entry.parentOrders.filter(order => parentIds.has(order.parentNodeId)) };
}

async function restoreWorkspaceNode(set: Set, get: () => WorkspaceState, before: WorkspaceState, rootNodeId: string, nodeIds: string[], current: () => boolean) {
  const owner = before.appActionHistory.application!;
  const recorded = owner.undo.findLast(operation => operation.domain === 'workspace' && operation.entry.type === 'workspace.delete'
    && operation.entry.nodeIds.includes(rootNodeId));
  const existing = recorded?.domain === 'workspace' && recorded.entry.type === 'workspace.delete'
    ? narrowDeletion(recorded.entry, nodeIds) : null;
  const live = { ...before, ...applyWorkspaceTrashLifecycle(before, nodeIds, null) };
  const mutation = computeDeleteNodesMutation(live, nodeIds, before.trashedNodeDeletedAtById[rootNodeId], 'receipt');
  if (!mutation) return null;
  const deletion = existing
    ?? createWorkspaceDeleteHistoryEntry({ beforeState: live, afterState: before, kind: before.nodesById[rootNodeId]!.kind, mutation, rootNodeId });
  if (!existing) deletion.parentOrders = deletion.parentOrders.map(order => ({ ...order,
    childIds: order.childIds.filter(id => !nodeIds.includes(id)) }));
  const entry: WorkspaceRestoreHistoryEntry = { id: createWorkspaceActionHistoryEntryId(), title: 'Restore Item', type: 'workspace.restore', deletion };
  admitApplicationAction(set, entry);
  try {
    const result = await applyWorkspaceDeleteHistory({ entry: deletion, get, mode: 'undo', mutationTimestamp: new Date().toISOString() });
    if (result.status !== 'applied' || result.entry.type !== 'workspace.delete') throw new Error('restore_not_committed');
    if (current()) set(state => ({ ...result.patch, ...settleApplicationAction(state, entry.id, { ...entry, deletion: result.entry as typeof deletion }) }));
    return rootNodeId;
  } catch {
    if (current()) set(state => settleApplicationAction(state, entry.id, null));
    showAppRuntimeNotice('The item could not be restored.', 'error');
    return null;
  }
}
