import {
  resolveRestoreNodeCandidates,
  type RestoreNodeCandidate
} from '../../../../../lib/core/database/nodeRestoreConflicts';
import { INBOX_NODE_ID } from '../../../../../lib/core/database/specialNodeIds';
import type { WorkspaceSnapshot } from '../../../../../lib/core/database/workspaceSnapshot';
import type { WorkspaceNodeSnapshot } from '../../../../../lib/core/database/workspaceSnapshotHelpers';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { ensureSyncSpecialRootNodes } from '../../../../../lib/core/sync/syncSpecialRootNodes';
import { applyTrashRestorePlacement, collectTrashRestoreIds, withoutSkippedBranches, type TrashRestorePlacement } from '../../../../features/nodes/model/trashRestorePlan';
import type { ReviewSessionState } from '../../../../store/workspaceStoreTypes';

import { runCompanionHistoryMutation } from './companionFlowHistory';
import { restoreCompanionPdfOpenings } from './companionImportedPdfText';
import { commitCompanionNodeHistoryWithDb, createCompanionMetadataVersions } from './companionNodeHistory';
import { loadCompanionBatchTrashNodes, maintainCompanionBatchTrashReading, withStoredTrashReadings } from './companionTrashSequentialReading';
import { collectCompanionBatchSubtree } from './companionWorkspaceBatchTrash';
import { iosCompanionHostName } from './iosCompanionMutationState';

export interface CompanionTrashRestoreOptions {
  /** Where branches go when something above them is in Trash too; their path is restored by default. */
  placement?: TrashRestorePlacement;
  flow?: { session: ReviewSessionState } | undefined;
  /** The stored versions the caller restores from; a newer one rejects the whole restore. */
  expected?: WorkspaceSnapshot['nodesById'];
  /** The restore time; the current time by default. */
  now?: string | undefined;
  /** The version id of the first target. */
  versionId?: string | undefined;
}

type RestoreTarget = { id: string; version?: string };

/** The one phone restore: the selection, what was deleted together with it, and its trashed path or a place in Inbox. */
export function restoreCompanionBatchFromTrash(targets: readonly RestoreTarget[], options: CompanionTrashRestoreOptions = {}) {
  const placement = options.placement ?? 'path';
  let changed = { nodeIds: [] as string[], readingNodeIds: [] as string[] };
  return runCompanionHistoryMutation(async db => {
    const host = await iosCompanionHostName(db);
    const now = options.now ?? new Date().toISOString();
    const targetIds = targets.map(target => target.id);
    const createdRoots = placement === 'inbox' ? await ensureSyncSpecialRootNodes(db, [{ nodeId: INBOX_NODE_ID, referencedAt: now }]) : [];
    // Restoring reads the restored subtrees, the path above them and, for imports, the live nodes sharing their fingerprints.
    const loaded = await loadCompanionBatchTrashNodes(db, targetIds, host, placement === 'inbox' ? [INBOX_NODE_ID] : []);
    if (targets.some(({ id, version }) => id.startsWith('special-') || !loaded.nodes[id]?.deletedAt ||
      (version !== undefined && loaded.nodes[id].currentVersionId !== version))) throw new Error('workspace_batch_selection_changed');
    const plan = await planRestore(db, loaded.nodes, targetIds, placement);
    if (options.expected && plan.written.some(node => options.expected![node.id]?.currentVersionId !== node.currentVersionId)) {
      throw new Error('local_restore_not_applied');
    }
    const writtenIds = plan.written.map(node => node.id);
    // Only Sequential Reading maintenance consumes the restored topics' stored reading profiles.
    const nodes = loaded.nodeOrder ? await withStoredTrashReadings(db, loaded.nodes, writtenIds, host) : loaded.nodes;
    const restored = plan.written.map(node => ({ ...node, reading: nodes[node.id]!.reading, updatedAt: now }));
    const restoredIds = new Set(writtenIds);
    const readings = await maintainCompanionBatchTrashReading(db, { ...loaded, nodes },
      { ...nodes, ...Object.fromEntries(restored.map(node => [node.id, node])) },
      [...plan.ancestorIds, ...targetIds.filter(id => restoredIds.has(id))], now);
    const records = await createCompanionMetadataVersions(db, restored, host,
      options.versionId ? restored.map(node => node.id === targetIds[0] ? options.versionId : undefined) : undefined);
    // Undo checks the whole subtree of a single restored branch; a restored path leaves its other content in Trash.
    const subtreeIds = targets.length === 1 && writtenIds[0] === targetIds[0]
      ? collectCompanionBatchSubtree(nodes, targetIds).map(node => node.id) : null;
    const session = options.flow?.session;
    await commitCompanionNodeHistoryWithDb(db, records, 'Restore from Trash', 'local_restore', subtreeIds, readings,
      session ? { beforeSession: session, afterSession: session } : undefined, host);
    await restoreCompanionPdfOpenings(db, restored);
    changed = { nodeIds: [...writtenIds, ...createdRoots], readingNodeIds: readings.map(change => change.nodeId) };
    return { restoredNodeIds: writtenIds, skippedConflicts: plan.skippedConflicts, restored };
  }, () => ({ kind: 'nodes', nodeIds: changed.nodeIds, structure: true, metadata: true,
    ...(changed.readingNodeIds.length ? { readingNodeIds: changed.readingNodeIds } : {}) }));
}

async function planRestore(db: DbPort, nodes: WorkspaceSnapshot['nodesById'], targetIds: readonly string[], placement: TrashRestorePlacement) {
  const ids = collectTrashRestoreIds(nodes, targetIds);
  const result = resolveRestoreNodeCandidates(ids, await loadRestoreCandidates(db, ids.map(id => nodes[id]!)));
  const restoredIds = withoutSkippedBranches(nodes, ids, result.skippedConflicts.map(conflict => conflict.trashNodeId));
  const written = applyTrashRestorePlacement(nodes, restoredIds, placement);
  return { written, skippedConflicts: result.skippedConflicts,
    ancestorIds: written.map(node => node.id).filter(id => !restoredIds.includes(id)) };
}

// The live and trashed nodes sharing each imported node's fingerprints, tagged with the asking node's position.
const MATCHING_IMPORTS_SQL = `SELECT p.key AS position, n.id, n.created_at, n.deleted_at, n.import_source_fingerprint,
  n.import_content_fingerprint FROM json_each(?) p CROSS JOIN nodes n
  WHERE n.import_source_fingerprint = json_extract(p.value, '$[0]') AND n.import_content_fingerprint = json_extract(p.value, '$[1]')`;

async function loadRestoreCandidates(db: DbPort, trashed: readonly WorkspaceNodeSnapshot[]) {
  const candidates = new Map<string, RestoreNodeCandidate>(trashed.map(node => [node.id, candidate(node)]));
  const imported = trashed.filter(node => node.importSourceFingerprint && node.importContentFingerprint);
  if (!imported.length) return [...candidates.values()];
  // Every imported node's matches are read in one statement and taken in the order of the nodes.
  const rows = await db.query(MATCHING_IMPORTS_SQL, [JSON.stringify(imported.map(node =>
    [node.importSourceFingerprint, node.importContentFingerprint]))]);
  const ordered = rows.map((row, index) => ({ row, index }))
    .sort((left, right) => Number(left.row.position) - Number(right.row.position) || left.index - right.index);
  for (const { row } of ordered) {
    const id = String(row.id);
    if (!candidates.has(id)) candidates.set(id, { id, createdAt: String(row.created_at),
      deletedAt: typeof row.deleted_at === 'string' ? row.deleted_at : null,
      importSourceFingerprint: row.import_source_fingerprint as string, importContentFingerprint: row.import_content_fingerprint as string });
  }
  return [...candidates.values()];
}

function candidate(node: WorkspaceNodeSnapshot): RestoreNodeCandidate {
  return { id: node.id, createdAt: node.createdAt, deletedAt: node.deletedAt ?? null,
    importSourceFingerprint: node.importSourceFingerprint ?? null, importContentFingerprint: node.importContentFingerprint ?? null };
}
