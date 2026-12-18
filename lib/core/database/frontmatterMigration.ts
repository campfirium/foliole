import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';
import { type DbPort, type DbParams } from '../sync/dbPort.js';
import { buildRemoteNodeVersionUpsert } from '../sync/syncNodeApplyStatements.js';
import { appliedNodeSyncStateStatement } from '../sync/syncNodeStateApplyExecutor.js';

import { type FrontmatterMigrationPlan, type FrontmatterMigrationStep, planFrontmatterMigration, shiftAnchorLink } from './frontmatterMigrationPlan.js';
import type { DatabaseMigrationTarget } from './migrationTypes.js';
import { DELETE_NODE_SEARCH_PENDING_SQL, INSERT_NODE_SEARCH_PENDING_SQL } from './searchPendingState.js';
import { hashTextBody } from './textBodyHash.js';
import { WORKSPACE_SEARCH_QUEUED_REVISION_KEY, WORKSPACE_SEARCH_SOURCE_IDENTITY_KEY, WORKSPACE_SEARCH_SOURCE_REVISION_KEY } from './workspaceSearchSourceState.js';

const SOURCE_SQL = `SELECT n.id, n.content, n.body_blob_hash, v.version_id, v.parent_version_id, v.host_name,
  v.created_at AS version_created_at, v.content_hash, v.body_text, v.snapshot_json
  FROM nodes n JOIN node_sync_versions v ON v.version_id = n.current_version_id ORDER BY n.id`;
type SourceRow = { id: string; content: string; body_blob_hash: string | null; version_id: string;
  parent_version_id: string | null; host_name: string; version_created_at: string; content_hash: string;
  body_text: string | null; snapshot_json: string | null };
type Statement = { sql: string; params: DbParams };
/**
 * What this device holds on the node row itself. It can be newer than the current version: anchor repair moves
 * highlights without publishing one, and the version may not carry the import fingerprints.
 */
const ROW_SQL = `SELECT id, parent_id, anchor_link, anchor_source_version_id, sync_dirty FROM nodes`;
type LiveRow = { id: string; parent_id: string | null; anchor_link: string | null;
  anchor_source_version_id: string | null; sync_dirty: number };

/** The current version of every node as the planner reads it. */
function sourceRecords(rows: readonly SourceRow[]) {
  const records: NativeSyncNodeRecord[] = [];
  for (const row of rows) {
    const snapshot = JSON.parse(row.snapshot_json ?? 'null') as NativeSyncNodeRecord['snapshot'] | null;
    // A version without a stored snapshot gives the plan nothing to move; the node stays as it is.
    if (!snapshot) continue;
    // A body this device does not hold completely is unknown to the plan, which then keeps the whole unit as is.
    const complete = !snapshot.body_blob_hash || hashTextBody(row.content) === snapshot.body_blob_hash;
    records.push({ ancestor_version_ids: [], body_text: complete ? row.content : null, content_hash: row.content_hash,
      host_name: row.host_name, object_id: row.id, object_type: 'node', parent_version_id: row.parent_version_id,
      snapshot, updated_at: snapshot.updated_at, version_created_at: row.version_created_at,
      version_id: row.version_id });
  }
  return records;
}

function stepStatements(step: FrontmatterMigrationStep, row: LiveRow, searchQueued: boolean, now: string): Statement[] {
  const { record } = step;
  const version = buildRemoteNodeVersionUpsert(record)!;
  const statements: Statement[] = [
    { sql: version.sql, params: version.params },
    { sql: `INSERT INTO node_sync_version_parents (version_id, parent_version_id, ordinal) VALUES (?, ?, 0)
      ON CONFLICT(version_id, parent_version_id) DO NOTHING`, params: [record.version_id!, step.previousVersionId] },
    // Only what the migration changes: rewriting the row from the version would undo what this device keeps there.
    step.frontmatter
      ? { sql: 'UPDATE nodes SET content = ?, body_blob_hash = ?, frontmatter = ?, current_version_id = ? WHERE id = ?',
        params: [step.body, hashTextBody(step.body), step.frontmatter, record.version_id!, step.nodeId] }
      : { sql: 'UPDATE nodes SET current_version_id = ? WHERE id = ?', params: [record.version_id!, step.nodeId] },
    { ...appliedNodeSyncStateStatement(record, { baseContentHash: null, syncDirty: row.sync_dirty }) } as Statement
  ];
  // Positions on this device are character offsets into the body that just lost its leading block.
  if (step.frontmatter) {
    const cut = step.frontmatter.length;
    // The row now names the shorter body's hash; its bytes must exist like those of any other stored body.
    statements.push(...bodyBlobStatements(step.body, now),
      { sql: 'UPDATE node_reading_host_state SET reading_position = MAX(0, reading_position - ?) WHERE node_id = ?',
        params: [cut, step.nodeId] },
      { sql: `UPDATE node_view_state SET reading_offset = MAX(0, reading_offset - ?),
        selection_from = MAX(0, selection_from - ?), selection_to = MAX(0, selection_to - ?) WHERE node_id = ?`,
      params: [cut, cut, cut, step.nodeId] });
  }
  if (searchQueued) {
    statements.push({ sql: DELETE_NODE_SEARCH_PENDING_SQL, params: [step.nodeId] },
      { sql: INSERT_NODE_SEARCH_PENDING_SQL, params: [step.nodeId, now, now] });
  }
  return statements;
}

function bodyBlobStatements(body: string, now: string): Statement[] {
  const hash = hashTextBody(body);
  const data = new TextEncoder().encode(body);
  return [{ sql: `INSERT INTO content_blobs (hash, storage_key, kind, mime_type, compression, original_size_bytes,
      stored_size_bytes, original_sha256, stored_sha256, availability, created_at, cached_at, last_verified_at)
      VALUES (?, ?, 'text_body', 'text/plain', 'none', ?, ?, ?, ?, 'local', ?, ?, ?) ON CONFLICT(hash) DO NOTHING`,
  params: [hash, `text/${hash}`, data.length, data.length, hash, hash, now, now, now] },
  { sql: 'INSERT INTO content_blob_data (hash, data) VALUES (?, ?) ON CONFLICT(hash) DO NOTHING', params: [hash, data] }];
}

/** The highlights this device shows into a body that lost its leading block, moved from where the row has them. */
function anchorStatements(plan: FrontmatterMigrationPlan, rows: readonly LiveRow[]): Statement[] {
  const moved = new Map(plan.migrated.filter(step => step.frontmatter).map(step => [step.nodeId, step]));
  return rows.flatMap(row => {
    const parent = row.parent_id ? moved.get(row.parent_id) : undefined;
    if (!parent) return [];
    const shift = shiftAnchorLink(row.anchor_link, parent.frontmatter!.length);
    const checked = row.anchor_source_version_id === parent.previousVersionId;
    if (shift.kind === 'none' && !checked) return [];
    const sourceVersionId = checked ? parent.record.version_id! : row.anchor_source_version_id;
    const anchorLink = shift.kind === 'none' ? row.anchor_link : shift.value;
    const unlocated = shift.kind === 'unlocated' ? ", anchor_resolution_status = 'unmapped_missing'" : '';
    return [{ sql: `UPDATE nodes SET anchor_link = ?, anchor_source_version_id = ?${unlocated} WHERE id = ?`,
      params: [anchorLink, sourceVersionId, row.id] }];
  });
}

/** Writes the planned successors as already-settled versions: every device derives the same ones, so none is pushed. */
export function frontmatterMigrationStatements(plan: FrontmatterMigrationPlan, rows: readonly LiveRow[],
  searchQueued: boolean, now: string) {
  const byId = new Map(rows.map(row => [row.id, row]));
  const statements = [...plan.migrated.flatMap(step => stepStatements(step, byId.get(step.nodeId)!, searchQueued, now)),
    ...anchorStatements(plan, rows)];
  if (searchQueued && plan.migrated.length) {
    statements.push(
      ...[[WORKSPACE_SEARCH_SOURCE_IDENTITY_KEY, globalThis.crypto.randomUUID()], [WORKSPACE_SEARCH_QUEUED_REVISION_KEY, '0'],
        [WORKSPACE_SEARCH_SOURCE_REVISION_KEY, '0']].map(([key, value]) => ({
        sql: 'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING',
        params: [key!, value!, now] })),
      { sql: 'UPDATE settings SET value = CAST(value AS INTEGER) + 1, updated_at = ? WHERE key = ?',
        params: [now, WORKSPACE_SEARCH_SOURCE_REVISION_KEY] },
      { sql: 'UPDATE settings SET value = (SELECT value FROM settings WHERE key = ?), updated_at = ? WHERE key = ?',
        params: [WORKSPACE_SEARCH_SOURCE_REVISION_KEY, now, WORKSPACE_SEARCH_QUEUED_REVISION_KEY] });
  }
  return statements;
}

/** Only the given nodes and the children anchored in them, as the migration would have seen them. */
function scopedRecords(records: NativeSyncNodeRecord[], nodeIds?: ReadonlySet<string>) {
  if (!nodeIds) return records;
  return records.filter(record => nodeIds.has(record.object_id) ||
    (record.snapshot.parent_id != null && nodeIds.has(record.snapshot.parent_id)));
}

/**
 * The enclosing schema transaction owns atomicity: a failure leaves no node half moved and the step reruns whole.
 * `nodeIds` limits the move to nodes whose current version only became complete after the schema step ran.
 */
export function migrateNodeFrontmatter(sqlite: DatabaseMigrationTarget, now = new Date().toISOString(),
  nodeIds?: ReadonlySet<string>) {
  const plan = planFrontmatterMigration(scopedRecords(sourceRecords(sqlite.prepare(SOURCE_SQL).all() as SourceRow[]), nodeIds));
  const rows = sqlite.prepare(ROW_SQL).all() as LiveRow[];
  for (const statement of frontmatterMigrationStatements(plan, rows, true, now)) {
    sqlite.prepare(statement.sql).run(...statement.params);
  }
  return plan;
}

export async function migrateCompanionNodeFrontmatter(db: DbPort, now = new Date().toISOString()) {
  const plan = planFrontmatterMigration(sourceRecords(await db.query<SourceRow>(SOURCE_SQL)));
  const rows = await db.query<LiveRow>(ROW_SQL);
  for (const statement of frontmatterMigrationStatements(plan, rows, false, now)) await db.run(statement.sql, statement.params);
  return plan;
}
