import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';
import { type DbPort, type DbParams } from '../sync/dbPort.js';
import { buildRemoteNodeVersionUpsert } from '../sync/syncNodeApplyStatements.js';
import { appliedNodeSyncStateStatement } from '../sync/syncNodeStateApplyExecutor.js';

import { chunkIds, FRONTMATTER_INDEX_SQL, type FrontmatterIndexRow, frontmatterMigrationBatches } from './frontmatterMigrationBatches.js';
import { type FrontmatterMigrationPlan, type FrontmatterMigrationStep, planFrontmatterMigration, shiftAnchorLink } from './frontmatterMigrationPlan.js';
import type { DatabaseMigrationTarget } from './migrationTypes.js';
import { DELETE_NODE_SEARCH_PENDING_SQL, INSERT_NODE_SEARCH_PENDING_SQL } from './searchPendingState.js';
import { hashTextBody } from './textBodyHash.js';
import { WORKSPACE_SEARCH_QUEUED_REVISION_KEY, WORKSPACE_SEARCH_SOURCE_IDENTITY_KEY, WORKSPACE_SEARCH_SOURCE_REVISION_KEY } from './workspaceSearchSourceState.js';

const marks = (ids: readonly string[]) => ids.map(() => '?').join(', ');
const sourceSql = (ids: readonly string[]) => `SELECT n.id, n.content, v.version_id, v.parent_version_id, v.host_name,
  v.created_at AS version_created_at, v.content_hash, v.snapshot_json
  FROM nodes n JOIN node_sync_versions v ON v.version_id = n.current_version_id WHERE n.id IN (${marks(ids)})`;
type SourceRow = { id: string; content: string; version_id: string;
  parent_version_id: string | null; host_name: string; version_created_at: string; content_hash: string;
  snapshot_json: string | null };
type Statement = { sql: string; params: DbParams };
/**
 * What this device holds on the node row itself. It can be newer than the current version: anchor repair moves
 * highlights without publishing one, and the version may not carry the import fingerprints.
 */
const rowSql = (ids: readonly string[]) => `SELECT id, parent_id, anchor_link, anchor_source_version_id, sync_dirty
  FROM nodes WHERE id IN (${marks(ids)}) OR parent_id IN (${marks(ids)})`;
type LiveRow = { id: string; parent_id: string | null; anchor_link: string | null;
  anchor_source_version_id: string | null; sync_dirty: number };

/** The current version of the given nodes as the planner reads it. */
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

/** Marks the workspace search source as changed once, with everything it queued. */
function searchRevisionStatements(now: string): Statement[] {
  return [
    ...[[WORKSPACE_SEARCH_SOURCE_IDENTITY_KEY, globalThis.crypto.randomUUID()], [WORKSPACE_SEARCH_QUEUED_REVISION_KEY, '0'],
      [WORKSPACE_SEARCH_SOURCE_REVISION_KEY, '0']].map(([key, value]) => ({
      sql: 'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING',
      params: [key!, value!, now] })),
    { sql: 'UPDATE settings SET value = CAST(value AS INTEGER) + 1, updated_at = ? WHERE key = ?',
      params: [now, WORKSPACE_SEARCH_SOURCE_REVISION_KEY] },
    { sql: 'UPDATE settings SET value = (SELECT value FROM settings WHERE key = ?), updated_at = ? WHERE key = ?',
      params: [WORKSPACE_SEARCH_SOURCE_REVISION_KEY, now, WORKSPACE_SEARCH_QUEUED_REVISION_KEY] }
  ];
}

export interface FrontmatterMigrationResult {
  /** Nodes that got a successor version. */
  migrated: string[];
  skipped: FrontmatterMigrationPlan['skipped'];
}

type Work = Statement & { read: boolean };

/**
 * The whole migration as one sequence of reads and writes, so the synchronous desktop driver and the asynchronous
 * mobile one run the same steps. Bodies are read one batch at a time and released before the next.
 * Successors are written as already-settled versions: every device derives the same ones, so none is pushed.
 */
function* migrationWork(searchQueued: boolean, now: string, nodeIds?: ReadonlySet<string>):
Generator<Work, FrontmatterMigrationResult, unknown[]> {
  const result: FrontmatterMigrationResult = { migrated: [], skipped: [] };
  const index = (yield { sql: FRONTMATTER_INDEX_SQL, params: [], read: true }) as FrontmatterIndexRow[];
  // Only the given nodes and the children anchored in them, as the migration would have seen them.
  const scoped = nodeIds ? index.filter(row => nodeIds.has(row.id) || (row.parent_id != null && nodeIds.has(row.parent_id))) : index;
  for (const batch of frontmatterMigrationBatches(scoped)) {
    const sources: SourceRow[] = [];
    const rows = new Map<string, LiveRow>();
    for (const ids of chunkIds(batch)) {
      sources.push(...(yield { sql: sourceSql(ids), params: ids, read: true }) as SourceRow[]);
      for (const row of (yield { sql: rowSql(ids), params: [...ids, ...ids], read: true }) as LiveRow[]) rows.set(row.id, row);
    }
    const plan = planFrontmatterMigration(sourceRecords(sources));
    for (const step of plan.migrated) {
      for (const statement of stepStatements(step, rows.get(step.nodeId)!, searchQueued, now)) yield { ...statement, read: false };
      result.migrated.push(step.nodeId);
    }
    for (const statement of anchorStatements(plan, [...rows.values()])) yield { ...statement, read: false };
    result.skipped.push(...plan.skipped);
  }
  if (searchQueued && result.migrated.length) {
    for (const statement of searchRevisionStatements(now)) yield { ...statement, read: false };
  }
  return result;
}

/**
 * The enclosing schema transaction owns atomicity: a failure leaves no node half moved and the step reruns whole.
 * `nodeIds` limits the move to nodes whose current version only became complete after the schema step ran.
 */
export function migrateNodeFrontmatter(sqlite: DatabaseMigrationTarget, now = new Date().toISOString(),
  nodeIds?: ReadonlySet<string>) {
  const work = migrationWork(true, now, nodeIds);
  let step = work.next();
  while (!step.done) {
    const { sql, params, read } = step.value;
    const statement = sqlite.prepare(sql);
    if (read) step = work.next(statement.all(...params));
    else { statement.run(...params); step = work.next([]); }
  }
  return step.value;
}

export async function migrateCompanionNodeFrontmatter(db: DbPort, now = new Date().toISOString()) {
  const work = migrationWork(false, now);
  let step = work.next();
  while (!step.done) {
    const { sql, params, read } = step.value;
    if (read) step = work.next(await db.query(sql, params));
    else { await db.run(sql, params); step = work.next([]); }
  }
  return step.value;
}
