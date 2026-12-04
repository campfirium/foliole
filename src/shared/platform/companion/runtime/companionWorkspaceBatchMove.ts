import { buildWorkspaceMetadataMutation } from '../../../../store/workspaceNodeMetadataMutation';
import { maintainWorkspaceSnapshotSequentialReading } from '../../../../store/workspaceSnapshotSequentialReading';

import { runCompanionHistoryMutation } from './companionFlowHistory';
import { commitCompanionNodeHistoryWithDb, createCompanionMetadataVersions } from './companionNodeHistory';
import type { CompanionBatchTarget } from './companionWorkspaceBatchTrash';
import { deriveCompanionBoundedWriteOrder } from './companionWriteNodeOrder';
import { loadCompanionWriteNodes } from './companionWriteNodes';
import { iosCompanionHostName } from './iosCompanionMutationState';

/** Moves the selected nodes under one parent as a single undoable action. */
export function moveCompanionBatch(targets: readonly CompanionBatchTarget[], parentNodeId: string | null) {
  let readingNodeIds: string[] = [];
  return runCompanionHistoryMutation(async db => {
    // The moved nodes, their ancestors and the target's ancestors suffice; the moved subtrees travel unchanged, so they
    // are probed and read only when Sequential Reading consumes them.
    const host = await iosCompanionHostName(db);
    const before = await loadCompanionWriteNodes(db, [], { host, attachments: false, sequentialReading: true, keptIds: targets.map(target => target.id), pathIds: [parentNodeId] });
    // The read is null only when a selected node is gone.
    if (!before) throw new Error('workspace_batch_selection_changed');
    if (targets.some(({ id, version }) => before[id]?.currentVersionId !== version)) {
      throw new Error('workspace_batch_selection_changed');
    }
    const now = new Date().toISOString();
    let after = before;
    const moved: string[] = [];
    const changed = new Map<string, (typeof before)[string]>();
    for (const { id } of targets) {
      if (after[id]?.parentNodeId === parentNodeId) continue;
      const mutation = buildWorkspaceMetadataMutation({ type: 'move', nodeId: id, parentNodeId }, after, now);
      after = { ...after, ...Object.fromEntries(mutation.nodes.map(node => [node.id, node])) };
      for (const node of mutation.nodes) changed.set(node.id, node);
      moved.push(id);
    }
    if (!moved.length) return [];
    const readings = maintainWorkspaceSnapshotSequentialReading({ before, after, changedNodeIds: moved,
      nodeOrder: await deriveCompanionBoundedWriteOrder(db, before, after, moved), now });
    const records = await createCompanionMetadataVersions(db, [...changed.values()], host);
    await commitCompanionNodeHistoryWithDb(db, records, 'Move', 'local_mutation', null, readings, undefined, host);
    readingNodeIds = readings.map(change => change.nodeId);
    return [...new Set([...moved, ...changed.keys()])];
  // The move names every node and Sequential Reading change it made,
  // so the refresh merges them and only falls back when the merge cannot be proven.
  }, nodeIds => ({ kind: 'nodes', nodeIds, structure: true, metadata: true, ...(readingNodeIds.length ? { readingNodeIds } : {}) }));
}
