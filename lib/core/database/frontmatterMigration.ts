import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';
import { type DbPort, type DbParams } from '../sync/dbPort.js';
import { buildRemoteNodeUpdate, buildRemoteNodeVersionUpsert } from '../sync/syncNodeApplyStatements.js';
import { appliedNodeSyncStateStatement } from '../sync/syncNodeStateApplyExecutor.js';

import { type FrontmatterMigrationPlan, type FrontmatterMigrationStep, planFrontmatterMigration } from './frontmatterMigrationPlan.js';
import type { DatabaseMigrationTarget } from './migrationTypes.js';
import { DELETE_NODE_SEARCH_PENDING_SQL, INSERT_NODE_SEARCH_PENDING_SQL } from './searchPendingState.js';
import { hashTextBody } from './textBodyHash.js';
import { WORKSPACE_SEARCH_QUEUED_REVISION_KEY, WORKSPACE_SEARCH_SOURCE_IDENTITY_KEY, WORKSPACE_SEARCH_SOURCE_REVISION_KEY } from './workspaceSearchSourceState.js';

const SOURCE_SQL = `SELECT n.id, n.content, n.body_blob_hash, v.version_id, v.parent_version_id, v.host_name,
  v.created_at AS version_created_at, v.content_hash, v.body_text, v.snapshot_json
  FROM nodes n JOIN node_sync_versions v ON v.version_id = n.current_version_id ORDER BY n.id`;
type SourceRow = { id: string; content: string; body_blob_hash: string | null; version_id: string;
  parent_version_id: string | null; host_name: string; version_created_at: string; content_hash: string;
  body_text: string | null; snapshot_json: string };
type Statement = { sql: string; params: DbParams };

/** The current version of every node as the planner reads it. */
function sourceRecords(rows: readonly SourceRow[]) {
  const records: NativeSyncNodeRecord[] = [];
  for (const row of rows) {
    const snapshot = JSON.parse(row.snapshot_json) as NativeSyncNodeRecord['snapshot'];
    // A body this device does not hold completely is unknown to the plan, which then keeps the whole unit as is.
    const complete = !snapshot.body_blob_hash || hashTextBody(row.content) === snapshot.body_blob_hash;
    records.push({ ancestor_version_ids: [], body_text: complete ? row.content : null, content_hash: row.content_hash,
      host_name: row.host_name, object_id: row.id, object_type: 'node', parent_version_id: row.parent_version_id,
      snapshot, updated_at: snapshot.updated_at, version_created_at: row.version_created_at,
      version_id: row.version_id });
  }
  return records;
}

function stepStatements(step: FrontmatterMigrationStep, searchQueued: boolean, now: string): Statement[] {
  const { record } = step;
  const bodyHash = hashTextBody(step.body);
  const version = buildRemoteNodeVersionUpsert(record)!;
  const node = buildRemoteNodeUpdate(record, bodyHash, 0);
  const statements: Statement[] = [
    { sql: version.sql, params: version.params },
    { sql: `INSERT INTO node_sync_version_parents (version_id, parent_version_id, ordinal) VALUES (?, ?, 0)
      ON CONFLICT(version_id, parent_version_id) DO NOTHING`, params: [record.version_id!, step.previousVersionId] },
    { sql: node.sql, params: node.params },
    { ...appliedNodeSyncStateStatement(record, { baseContentHash: null, syncDirty: 0 }) } as Statement
  ];
  // Positions on this device are character offsets into the body that just lost its leading block.
  if (step.frontmatter) {
    const cut = step.frontmatter.length;
    statements.push(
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

/** Writes the planned successors as already-settled versions: every device derives the same ones, so none is pushed. */
export function frontmatterMigrationStatements(plan: FrontmatterMigrationPlan, searchQueued: boolean, now: string) {
  const statements = plan.migrated.flatMap(step => stepStatements(step, searchQueued, now));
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

/** The enclosing schema transaction owns atomicity: a failure leaves no node half moved and the step reruns whole. */
export function migrateNodeFrontmatter(sqlite: DatabaseMigrationTarget, now = new Date().toISOString()) {
  const plan = planFrontmatterMigration(sourceRecords(sqlite.prepare(SOURCE_SQL).all() as SourceRow[]));
  for (const statement of frontmatterMigrationStatements(plan, true, now)) {
    sqlite.prepare(statement.sql).run(...statement.params);
  }
  return plan;
}

export async function migrateCompanionNodeFrontmatter(db: DbPort, now = new Date().toISOString()) {
  const plan = planFrontmatterMigration(sourceRecords(await db.query<SourceRow>(SOURCE_SQL)));
  for (const statement of frontmatterMigrationStatements(plan, false, now)) await db.run(statement.sql, statement.params);
  return plan;
}
