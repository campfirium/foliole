import { parseStoredAnchorLink } from '../database/anchorLinkCodec.js';

import type { DbPort, DbRow } from './dbPort.js';
import { remapRawAnchorLinkInContent } from './syncNodeAnchorRemap.js';
import { isStoredAncestorVersion } from './syncNodeGraph.js';

export type SyncNodeAnchorUnmappedReason =
  | 'ambiguous_text'
  | 'invalid_anchor_link'
  | 'missing_text'
  | 'no_locator'
  | 'non_text_locator';

export interface SyncNodeAnchorRepairRecord {
  anchorId: string | null;
  nodeId: string;
  parentNodeId: string;
}

export interface SyncNodeAnchorUnmappedRecord {
  anchorId: string | null;
  nodeId: string;
  parentNodeId: string;
  reason: SyncNodeAnchorUnmappedReason;
}

interface ChildAnchorRow extends DbRow {
  anchor_link: string | null;
  id: string;
  image_regions: string | null;
}

function remapChildAnchorInContent(
  row: ChildAnchorRow,
  content: string
) {
  return remapRawAnchorLinkInContent({
    content,
    imageRegions: row.image_regions,
    value: row.anchor_link ?? ''
  });
}

async function* loadDirectChildAnchors(port: DbPort, parentNodeId: string) {
  let after: string | null = null;
  for (;;) {
    const rows: ChildAnchorRow[] = await port.query<ChildAnchorRow>(
      `SELECT id, anchor_link, image_regions FROM nodes
       WHERE parent_id = ? AND deleted_at IS NULL AND anchor_link IS NOT NULL
         AND (? IS NULL OR id > ?) ORDER BY id LIMIT 32`,
      [parentNodeId, after, after]);
    if (rows.length === 0) return;
    for (const row of rows) yield row;
    after = rows[rows.length - 1]!.id;
  }
}

export async function readNodeBodyHash(port: DbPort, nodeId: string) {
  const [row] = await port.query<DbRow & { body_blob_hash: string | null }>(
    'SELECT body_blob_hash FROM nodes WHERE id = ?', [nodeId]);
  return row?.body_blob_hash ?? null;
}

/** Anchors follow the parent's text alone: a change of its properties must not stamp, and so republish, its children. */
export async function repairDirectChildAnchorsForAppliedParent(input: {
  content: string;
  excludedNodeIds?: ReadonlySet<string>;
  parentNodeId: string;
  port: DbPort;
  sourceVersionId: string | null;
  updatedAt: string;
}) {
  const repaired: SyncNodeAnchorRepairRecord[] = [];
  const unmapped: SyncNodeAnchorUnmappedRecord[] = [];
  for await (const row of loadDirectChildAnchors(input.port, input.parentNodeId)) {
    if (input.excludedNodeIds?.has(row.id)) {
      continue;
    }
    if (!row.anchor_link) {
      continue;
    }
    const anchorId = parseStoredAnchorLink(row.anchor_link)?.id ?? null;
    const result = remapChildAnchorInContent(row, input.content);
    if (!result) {
      await writeAnchorStatus(input.port, row.id, 'resolved', input.sourceVersionId, input.updatedAt);
      continue;
    }
    if (typeof result === 'string') {
      await writeAnchorStatus(
        input.port,
        row.id,
        result === 'ambiguous_text' ? 'unmapped_ambiguous' : 'unmapped_missing',
        input.sourceVersionId,
        input.updatedAt
      );
      unmapped.push({ anchorId, nodeId: row.id, parentNodeId: input.parentNodeId, reason: result });
      continue;
    }
    if (result.value === row.anchor_link && result.imageRegions === row.image_regions) {
      continue;
    }
    await writeRepairedAnchor(input.port, row.id, result, input.sourceVersionId, input.updatedAt);
    repaired.push({ anchorId, nodeId: row.id, parentNodeId: input.parentNodeId });
  }

  return { repaired, unmapped };
}

interface AppliedChildAnchorRow extends ChildAnchorRow {
  anchor_resolution_status: string | null;
  anchor_source_version_id: string | null;
  parent_node_id: string;
  parent_updated_at: string;
  parent_version_id: string;
  updated_at: string;
}

/**
 * An anchored child can arrive placed on text its parent no longer has here, with no later change of the parent to
 * repair it. Writes only a place or a status that really differs: a mere check stamp would become a new version on
 * every computer for every highlight received.
 */
export async function repairStaleAnchorsOfAppliedChildren(input: { nodeIds: readonly string[]; port: DbPort }) {
  const repaired: SyncNodeAnchorRepairRecord[] = [];
  const unmapped: SyncNodeAnchorUnmappedRecord[] = [];
  const rows = await input.port.query<AppliedChildAnchorRow>(
    `SELECT child.id, child.anchor_link, child.image_regions, child.anchor_resolution_status,
       child.anchor_source_version_id, child.updated_at, parent.id AS parent_node_id,
       parent.current_version_id AS parent_version_id, parent.updated_at AS parent_updated_at
     FROM json_each(?) applied
     JOIN nodes child ON child.id = applied.value
     JOIN nodes parent ON parent.id = child.parent_id
     WHERE child.deleted_at IS NULL AND child.anchor_link IS NOT NULL AND parent.deleted_at IS NULL
       AND parent.kind != 'folder' AND parent.current_version_id IS NOT NULL
       AND child.anchor_source_version_id IS NOT parent.current_version_id
     ORDER BY parent.id, child.id`,
    [JSON.stringify(input.nodeIds)]);
  let parentId = '';
  let content = '';
  for (const row of rows) {
    if (parentId !== row.parent_node_id) {
      parentId = row.parent_node_id;
      const [parent] = await input.port.query<DbRow & { content: string }>(
        'SELECT content FROM nodes WHERE id = ?', [parentId]);
      content = parent!.content;
    }
    const result = remapChildAnchorInContent(row, content);
    const moved = result !== null && typeof result !== 'string'
      && (result.value !== row.anchor_link || result.imageRegions !== row.image_regions);
    const status = result === 'ambiguous_text' ? 'unmapped_ambiguous'
      : result === 'missing_text' ? 'unmapped_missing' : 'resolved';
    // A place that still fits keeps an unchecked status; only an earlier failure is taken back.
    const restated = result === null ? row.anchor_resolution_status?.startsWith('unmapped') === true
      : (result === 'ambiguous_text' || result === 'missing_text') && row.anchor_resolution_status !== status;
    if (!moved && !restated) continue;
    if (await isCheckedAgainstAnotherLine(input.port, row)) continue;
    // Computers repairing the same child from the same parent must write the same facts.
    const updatedAt = row.updated_at > row.parent_updated_at ? row.updated_at : row.parent_updated_at;
    const record = { anchorId: parseStoredAnchorLink(row.anchor_link!)?.id ?? null, nodeId: row.id,
      parentNodeId: row.parent_node_id };
    if (moved) {
      await writeRepairedAnchor(input.port, row.id, result, row.parent_version_id, updatedAt);
      repaired.push(record);
    } else {
      await writeAnchorStatus(input.port, row.id, status, row.parent_version_id, updatedAt);
      if (typeof result === 'string') unmapped.push({ ...record, reason: result });
    }
  }
  return { repaired, unmapped };
}

/** The child was checked on a newer or parallel parent version; repairing it here would move it backwards. */
async function isCheckedAgainstAnotherLine(port: DbPort, row: AppliedChildAnchorRow) {
  const source = row.anchor_source_version_id;
  if (!source) return false;
  const [stored] = await port.query('SELECT 1 FROM node_sync_versions WHERE version_id = ?', [source]);
  return Boolean(stored) && !await isStoredAncestorVersion(port, source, row.parent_version_id);
}

function writeRepairedAnchor(port: DbPort, nodeId: string, anchor: { imageRegions: string | null; value: string },
  sourceVersionId: string | null, updatedAt: string) {
  return port.run(`UPDATE nodes SET anchor_link = ?, image_regions = ?, anchor_resolution_status = 'resolved',
    anchor_source_version_id = ?, sync_dirty = 1, updated_at = ? WHERE id = ?`,
  [anchor.value, anchor.imageRegions, sourceVersionId, updatedAt, nodeId]);
}

function writeAnchorStatus(
  port: DbPort,
  nodeId: string,
  status: 'resolved' | 'unmapped_ambiguous' | 'unmapped_missing',
  sourceVersionId: string | null,
  updatedAt: string
) {
  return port.run(
    `UPDATE nodes SET anchor_resolution_status = ?, anchor_source_version_id = ?, sync_dirty = 1, updated_at = ?
     WHERE id = ? AND (anchor_resolution_status IS NOT ? OR anchor_source_version_id IS NOT ?)`,
    [status, sourceVersionId, updatedAt, nodeId, status, sourceVersionId]
  );
}
