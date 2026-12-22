import type { DatabaseDriver, DatabaseRow } from '../../lib/core/database/driver.js';
import { resolveNodeBody, type NodeBodyRow } from '../../lib/core/database/nodeBodyResolution.js';
import { readBodyPartIds } from '../../lib/core/database/partitionedNodeBody.js';
import { requireDatabaseHostName } from '../../lib/core/database/syncHostIdentity.js';
import { WORKSPACE_BODY_STATUS_SQL } from '../../lib/core/database/workspaceBodyStatus.js';
import { buildWorkspaceSnapshotNode } from '../../lib/core/database/workspaceSnapshotHelpers.js';
import type {
  NativeNodeMutationPatchResult,
  NativeNodeSnapshotArgs,
  NativeTextImportResult
} from '../../lib/platform/nativeContract.js';
import { openDatabaseConnection } from '../database/connection.js';

import { loadImportMutationScope, loadVisibleChildOrders } from './importNodeMutationScope.js';

interface ImportedNodeRow extends DatabaseRow, NodeBodyRow {
  anchor_link: string | null;
  body_blob_hash: string | null;
  body_status: string | null;
  content: string;
  created_at: string;
  deleted_at: string | null;
  desired_retention: number | null;
  enable_short_term: number | null;
  frontmatter: string | null;
  hide_title_heading: number;
  id: string;
  image_regions: string | null;
  is_title_manual: number;
  kind: string | null;
  manual_child_order: string | null;
  opening_text: string | null;
  parent_id: string | null;
  priority: number | null;
  reading_interval_duration_ms: number | null;
  reading_interval_growth_factor: number | null;
  reading_last_handled_at: string | null;
  reading_next_at: string | null;
  reading_position: number | null;
  reading_priority: number | null;
  reading_repetition_count: number | null;
  reading_state: string | null;
  reveal: string | null;
  review_difficulty: number | null;
  review_due: string | null;
  review_elapsed_days: number | null;
  review_lapses: number | null;
  review_last_review_at: string | null;
  review_reps: number | null;
  review_scheduled_days: number | null;
  review_stability: number | null;
  review_stability_fast?: number | null;
  review_state: number | null;
  sequential_reading_enabled: number | null;
  shelved_at: string | null;
  title: string;
  updated_at: string;
  virtual_filter: string | null;
}

function hasPersistedNode(result: NativeTextImportResult) {
  return typeof result.node_id === 'string';
}

function isPatchableImport(result: NativeTextImportResult) {
  return hasPersistedNode(result) && result.result_status !== 'failed' && result.source_kind !== 'epub';
}

function readImportedNodeRows(driver: DatabaseDriver, nodeIds: string[]) {
  if (nodeIds.length === 0) {
    return [];
  }
  const placeholders = nodeIds.map(() => '?').join(', ');
  const hostName = requireDatabaseHostName(driver);
  return driver.queryAll<ImportedNodeRow>(
    `SELECT
       n.id,
       n.parent_id,
       n.kind,
       n.priority,
       n.desired_retention,
       n.enable_short_term,
       n.sequential_reading_enabled,
       n.shelved_at,
       n.manual_child_order,
       n.title,
       n.is_title_manual,
       n.hide_title_heading,
       n.virtual_filter,
       n.body_blob_hash,
       n.opening_text,
       ${WORKSPACE_BODY_STATUS_SQL} AS body_status,
       n.content,
       n.frontmatter,
       n.reveal,
       n.anchor_link,
       n.image_regions,
       n.created_at,
       n.updated_at,
       n.deleted_at,
       rd.interval_duration_ms AS reading_interval_duration_ms,
       rd.interval_growth_factor AS reading_interval_growth_factor,
       rd.last_handled_at AS reading_last_handled_at,
       rd.next_at AS reading_next_at,
       rd.priority AS reading_priority,
       rds.reading_position AS reading_position,
       rd.repetition_count AS reading_repetition_count,
       rd.state AS reading_state,
       nr.due AS review_due,
       nr.last_review_at AS review_last_review_at,
       nr.state AS review_state,
       nr.stability AS review_stability, nr.stability_fast AS review_stability_fast,
       nr.difficulty AS review_difficulty,
       nr.elapsed_days AS review_elapsed_days,
       nr.scheduled_days AS review_scheduled_days,
       nr.reps AS review_reps,
       nr.lapses AS review_lapses
     FROM nodes n
     LEFT JOIN node_reading rd ON rd.node_id = n.id
     LEFT JOIN node_reading_host_state rds ON rds.node_id = n.id AND rds.host_name = ?
     LEFT JOIN node_review nr ON nr.node_id = n.id
     WHERE n.id IN (${placeholders})`,
    [hostName, ...nodeIds]
  );
}

function toNodeMutationSnapshot(row: ImportedNodeRow, positionOf: (nodeId: string) => number | null): NativeNodeSnapshotArgs {
  const body = resolveNodeBody(row);
  const node = buildWorkspaceSnapshotNode({
    ...row,
    content: body.content
  });
  return {
    nodeId: node.id,
    parentNodeId: node.parentNodeId,
    kind: node.kind,
    priority: node.priority ?? null,
    desiredRetention: node.desiredRetention ?? null,
    enableShortTerm: node.enableShortTerm ?? null,
    sequentialReadingEnabled: node.sequentialReadingEnabled ?? null,
    shelvedAt: node.shelvedAt ?? null,
    manualChildOrder: node.kind === 'folder' ? node.manualChildOrder ?? null : null,
    title: node.title,
    isTitleManual: node.isTitleManual,
    hideTitleHeading: node.hideTitleHeading,
    content: node.content,
    frontmatter: node.frontmatter ?? null,
    virtualFilter: node.virtualFilter ?? null,
    reveal: node.reveal,
    anchorLink: node.anchorLink,
    imageRegions: node.imageRegions ?? null,
    reading: node.reading,
    review: node.review,
    position: positionOf(node.id),
    createdAt: node.createdAt,
    updatedAt: node.updatedAt
  };
}

/** The named nodes and the visible child sequences of the parents a mutation changed. */
export function buildScopedNodeMutationPatch(
  driver: DatabaseDriver, nodeIds: string[], parentNodeIds: Iterable<string | null>
) {
  const rows = readImportedNodeRows(driver, nodeIds);
  if (rows.length !== nodeIds.length) throw new Error('node_mutation_snapshot_missing');
  const { childOrders, positionOf } = loadVisibleChildOrders(driver, parentNodeIds);
  return { childOrders, nodes: rows.map((row) => toNodeMutationSnapshot(row, positionOf)) };
}

export function buildImportNodeMutationPatch(
  results: Array<NativeTextImportResult | null | undefined>
): NativeNodeMutationPatchResult | null {
  const persisted = results.filter((result): result is NativeTextImportResult => Boolean(result && hasPersistedNode(result)));
  if (persisted.length === 0 || persisted.some((result) => !isPatchableImport(result))) {
    return null;
  }
  const patchable = persisted;
  const nodeIds = [...new Set(patchable.map((result) => result.node_id).filter((nodeId): nodeId is string => Boolean(nodeId)))];
  let driver: DatabaseDriver;
  try {
    driver = openDatabaseConnection().driver;
  } catch {
    return null;
  }
  if (nodeIds.some((id) => readBodyPartIds(driver, id).length > 0)) return null;
  const nodeRows = readImportedNodeRows(driver, nodeIds);
  if (nodeRows.length !== nodeIds.length) {
    return null;
  }
  const batchStartedAt = patchable.map((result) => result.imported_at).sort()[0]!;
  const scope = loadImportMutationScope(driver, nodeRows, batchStartedAt);
  let nodes: NativeNodeSnapshotArgs[];
  try {
    nodes = [...nodeRows, ...readImportedNodeRows(driver, scope.createdNodeIds)]
      .map((row) => toNodeMutationSnapshot(row, scope.positionOf));
  } catch {
    return null;
  }
  return {
    createdNodeIds: patchable
      .filter((result) => result.duplicate_semantic === 'new' && result.node_id)
      .map((result) => result.node_id as string),
    childOrders: scope.childOrders,
    nodes,
    updatedNodeIds: patchable
      .filter((result) => result.duplicate_semantic === 'updated' && result.node_id)
      .map((result) => result.node_id as string)
  };
}

export function withTextImportNodeMutationPatch<T extends NativeTextImportResult | null>(result: T): T {
  const nodeMutationPatch = buildImportNodeMutationPatch([result]);
  return (nodeMutationPatch && result ? { ...result, node_mutation_patch: nodeMutationPatch } : result) as T;
}

export function withDirectoryImportNodeMutationPatch<T extends { entries: NativeTextImportResult[] }>(result: T): T {
  const nodeMutationPatch = buildImportNodeMutationPatch(result.entries);
  return nodeMutationPatch ? { ...result, node_mutation_patch: nodeMutationPatch } : result;
}
