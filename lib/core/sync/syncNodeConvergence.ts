import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';

import type { DbPort } from './dbPort.js';
import { collectNodeVersionPayloads } from './nodeVersionPayloadCollector.js';
import { reviveDeletedFoldersForLaterChildren } from './syncFolderChildRevival.js';
import { resolveFolderSourceConflict } from './syncFolderResolution.js';
import { followMergedCopiesInLists } from './syncGroupMergeMemberList.js';
import { collectMergeRecoveredNodes } from './syncGroupMergeRecoveredIndex.js';
import { captureMergedTrashState, keepMergedNodesOutOfTrash } from './syncGroupMergeTrash.js';
import { resolveItemSourceConflict } from './syncItemResolution.js';
import { applySyncNodeSourceWithDbPort, type ApplySyncNodesWithDbPortOptions } from './syncNodeApplyExecutor.js';
import { arraySyncNodeRecordSource, type SyncNodeRecordMetadata, type SyncNodeRecordSource } from './syncNodeRecordSource.js';
import type { DeferredVisibilityPruning } from './syncNodeVisibilityPruning.js';
import { breakNodeParentCycles } from './syncParentCycleResolution.js';
import { resolveTopicSourceConflict } from './syncTopicConflict.js';
import { expireTopicText, findTopicsWithExpiredText } from './topicTextExpiry.js';

type ConvergeOptions = { deferAlternativeSettlement?: boolean; collectVersionPayloads?: boolean;
  visibilityPruning?: DeferredVisibilityPruning; isolateNodeWrites?: ApplySyncNodesWithDbPortOptions['isolateNodeWrites'];
  attachmentOnlyNodeIds?: Iterable<string>;
  deletedHistoryReleaseHashes?: Map<string, ReadonlySet<string>>;
  rejectedNodes?: ReadonlyMap<string, string> };

export function applyConvergentSyncNodesWithDbPort(port: DbPort, records: NativeSyncNodeRecord[],
  options: ConvergeOptions = {}) {
  return applyConvergentSyncNodeSource(port, arraySyncNodeRecordSource(records), options);
}

export function applyConvergentSyncNodeSource<M extends SyncNodeRecordMetadata>(port: DbPort,
  source: SyncNodeRecordSource<M>, options: ConvergeOptions = {}, historySource = source) {
  return port.transaction(tx => convergeNodeSource(tx, source, options, historySource));
}

async function convergeNodeSource<M extends SyncNodeRecordMetadata>(port: DbPort,
  source: SyncNodeRecordSource<M>, options: ConvergeOptions, historySource: SyncNodeRecordSource<M>) {
  const knownNodeIds = await loadKnownNodeStateIds(port, source.records);
  const trashState = await captureMergedTrashState(port, source.records);
  const resolved = new Map<string, string>();
  const result = await applySyncNodeSourceWithDbPort(port, source, {
    enqueueSearchInvalidations: false, deferBodyRetirement: options.collectVersionPayloads === false,
    ...(options.deletedHistoryReleaseHashes ? { deletedHistoryReleaseHashes: options.deletedHistoryReleaseHashes } : {}),
    ...(options.visibilityPruning ? { visibilityPruning: options.visibilityPruning } : {}),
    ...(options.isolateNodeWrites ? { isolateNodeWrites: options.isolateNodeWrites,
      resolveNodeConflicts: async (tx, conflicts) => {
        const ids = new Set(conflicts);
        const records = source.records.filter(record => ids.has(record));
        const changed = await resolveGroup(tx, { ...source, records }, options.deferAlternativeSettlement);
        resolved.set(conflicts[0]!.object_id, changed);
      } } : {}),
    ...(options.attachmentOnlyNodeIds ? { attachmentOnlyNodeIds: options.attachmentOnlyNodeIds } : {})
  }, historySource);
  const records = source.records.filter(record => !options.rejectedNodes?.has(record.object_id));
  const conflicts = groupByObjectId(result.conflictNodes);
  const resolvedNodeIds = [...resolved].filter(([id]) => !options.rejectedNodes?.has(id)).map(([, changed]) => changed);
  if (!options.isolateNodeWrites) {
    for (const group of conflicts) resolvedNodeIds.push(await resolveGroup(port, { ...source, records: group }, options.deferAlternativeSettlement));
  }
  if (result.blockedIds.length > 0) {
    throw new Error(`sync_node_apply_blocked:${result.blockedIds.join(',')}`);
  }
  let expired = false;
  const now = new Date().toISOString();
  for (const nodeId of await findTopicsWithExpiredText(port, [...new Set(records.map(record => record.object_id))], now)) {
    if (await expireTopicText(port, nodeId, now)) expired = true;
  }
  const revivedIds = await reviveDeletedFoldersForLaterChildren(
    port, records, new Set([...result.appliedIds, ...resolvedNodeIds])
  );
  revivedIds.push(...await keepMergedNodesOutOfTrash(port, trashState, records, !options.deferAlternativeSettlement));
  revivedIds.push(...await collectMergeRecoveredNodes(port, trashState?.merge, records, revivedIds));
  if (trashState) revivedIds.push(...await followMergedCopiesInLists(port, records.map((record) => record.object_id)));
  revivedIds.push(...await breakNodeParentCycles(port, [...new Set([...result.appliedIds, ...resolvedNodeIds, ...revivedIds])]));
  if (options.collectVersionPayloads !== false) for (const nodeId of new Set(records.map(record => record.object_id))) {
    await collectNodeVersionPayloads(port, nodeId, Number.MAX_SAFE_INTEGER);
  }
  return {
    workspaceStructureChanged: result.workspaceStructureChanged,
    workspaceScopeExpanded: expired || result.workspaceScopeExpanded || revivedIds.length > 0 || conflicts.length > 0,
    workspaceNodeIds: [...new Set([...result.appliedIds, ...revivedIds,
      ...result.anchorRepairRecords.map(record => record.nodeId),
      ...result.unmappedAnchorRecords.map(record => record.nodeId)])],
    appliedNodeCount: new Set([
      ...result.appliedIds,
      ...resolvedNodeIds,
      ...records.filter((record) => !knownNodeIds.has(record.object_id)).map((record) => record.object_id)
    ]).size,
    handledConflictCount: conflicts.length,
    newNodeIds: records.filter((record) => !knownNodeIds.has(record.object_id))
      .map((record) => record.object_id),
    processedNodeIds: [...new Set([...records.map((record) => record.object_id), ...result.appliedIds, ...revivedIds])]
  };
}

async function resolveGroup<M extends SyncNodeRecordMetadata>(port: DbPort, source: SyncNodeRecordSource<M>, deferAlternatives = false) {
  if (source.records.every(record => record.snapshot.kind === 'folder')) {
    return (await resolveFolderSourceConflict(port, source)).object_id;
  }
  if (source.records.every(record => record.snapshot.kind === 'item')) {
    return (await resolveItemSourceConflict(port, source)).object_id;
  }
  if (source.records.some(record => record.snapshot.kind !== 'topic')) {
    throw new Error(`sync_node_conflict_kind_mismatch:${source.records[0]!.object_id}`);
  }
  return (await resolveTopicSourceConflict(port, source, false, deferAlternatives)).object_id;
}

async function loadKnownNodeStateIds(port: DbPort, records: readonly SyncNodeRecordMetadata[]) {
  const ids = [...new Set(records.map((record) => record.object_id))];
  if (ids.length === 0) return new Set<string>();
  const rows = await port.query<{ object_id: string }>(
    `SELECT object_id FROM sync_object_state
     WHERE object_type = 'node' AND object_id IN (${ids.map(() => '?').join(', ')})`,
    ids
  );
  return new Set(rows.map((row) => row.object_id));
}

export function resolveTopicConflict(port: DbPort, incomingRecords: NativeSyncNodeRecord[], collectVersionPayloads = true) {
  return resolveTopicSourceConflict(port, arraySyncNodeRecordSource(incomingRecords), collectVersionPayloads);
}

function groupByObjectId<M extends SyncNodeRecordMetadata>(records: readonly M[]) {
  const groups = new Map<string, M[]>();
  for (const record of records) {
    groups.set(record.object_id, [...groups.get(record.object_id) ?? [], record]);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, group]) => group);
}
