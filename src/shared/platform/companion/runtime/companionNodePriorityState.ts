import { parseStoredAnchorLink } from '../../../../../lib/core/database/anchorLinkCodec';
import { effectiveAnchorLinkSql } from '../../../../../lib/core/database/effectiveAnchorSql';
import { loadDerivedNodeOrderWithDbPort } from '../../../../../lib/core/database/parentChildOrder';
import type { WorkspaceRefreshScope } from '../../../../../lib/core/database/workspaceSnapshotRefresh';
import { WorkspaceNodePriorityState, type PriorityIndexNode } from '../../../../../lib/core/nodes/workspaceNodePriorityState';
import type { RegularPushQueuePriority } from '../../../../../lib/core/review/unifiedPushQueueRules';
import type { DbPort, DbRow } from '../../../../../lib/core/sync/dbPort';

interface PriorityRow extends DbRow {
  id: string; title: string; parent_id: string | null; priority: number | null; enforce_priority: number | null; created_at: string; deleted_at: string | null;
  kind: string | null; shelved_at: string | null; has_content: number; has_reveal: number; anchor_link: string | null;
}

export class CompanionNodePriorityState {
  private nodeOrder: readonly string[] | null = null;
  private state: WorkspaceNodePriorityState | null = null;
  private failure: unknown = null;
  revision = 0;
  private readonly pending = new Set<string>();
  private fullRefresh = false;
  private deferred = false;

  async read(db: DbPort, defaultPriority: RegularPushQueuePriority, initial?: Iterable<PriorityIndexNode>) {
    return (await this.readIndex(db, defaultPriority, initial)).priorities;
  }

  async readIndex(db: DbPort, defaultPriority: RegularPushQueuePriority, initial?: Iterable<PriorityIndexNode>) {
    await this.flushDeferred(db);
    if (this.failure) throw this.failure;
    if (!this.state) this.state = new WorkspaceNodePriorityState(initial ?? await readNodes(db), defaultPriority);
    this.state.setDefaultPriority(defaultPriority);
    return { priorities: this.state.priorities, paths: this.state.paths };
  }

  async readMetadata(db: DbPort) {
    await this.flushDeferred(db);
    if (this.failure) throw this.failure;
    return this.state?.metadata ?? null;
  }

  async readOrder(db: DbPort, initial?: readonly string[]): Promise<readonly string[]> {
    await this.flushDeferred(db);
    if (this.failure) throw this.failure;
    if (initial) this.nodeOrder = [...initial];
    if (!this.nodeOrder) {
      this.nodeOrder = await loadDerivedNodeOrderWithDbPort(db, undefined, true);
    }
    return this.nodeOrder;
  }

  async refresh(db: DbPort, scope: WorkspaceRefreshScope, defer = false) {
    const structure = scope.kind === 'full' || scope.structure;
    if (structure || (!this.state && scope.kind === 'nodes' && scope.nodeIds.length)) this.nodeOrder = null;
    if (scope.kind === 'full') this.fullRefresh = true;
    else for (const id of scope.nodeIds) this.pending.add(id);
    // Even a deferred commit makes previously prepared directory snapshots stale.
    if (structure || (scope.kind === 'nodes' && scope.nodeIds.length)) {
      this.revision += 1;
      if (defer && (this.fullRefresh || this.pending.size)) this.deferred = true;
    }
    if (!defer) await this.flush(db);
  }

  private async flushDeferred(db: DbPort) {
    if (this.deferred) await this.flush(db);
  }

  private async flush(db: DbPort) {
    this.deferred = false;
    if (!this.fullRefresh && !this.pending.size) return;
    try {
      if (this.state) {
        const ids = this.fullRefresh ? undefined : [...this.pending];
        const rows = await readNodes(db, ids);
        const existing = new Set(rows.map(node => node.id));
        const changed = this.state.update(rows, (ids ?? [...this.state.priorities.keys()]).filter(id => !existing.has(id)));
        if (changed) this.nodeOrder = null;
      }
      this.pending.clear();
      this.fullRefresh = false;
      this.failure = null;
    } catch (error) {
      this.failure = error;
      throw error;
    }
  }

  clear() {
    this.nodeOrder = null;
    this.state = null;
    this.failure = null;
    this.deferred = false;
    this.revision += 1;
    this.pending.clear();
    this.fullRefresh = false;
  }
}

async function readNodes(db: DbPort, ids?: readonly string[]) {
  const rows = await db.query<PriorityRow>(`${ids ? 'WITH changed(id) AS (SELECT value FROM json_each(?)) ' : ''}SELECT id, title, parent_id, priority, created_at, deleted_at, kind, shelved_at, enforce_priority,
    CASE WHEN body_blob_hash IS NOT NULL OR LENGTH(TRIM(content)) > 0 THEN 1 ELSE 0 END AS has_content,
    CASE WHEN reveal IS NOT NULL THEN 1 ELSE 0 END AS has_reveal,
    ${effectiveAnchorLinkSql('')} FROM nodes${ids
    ? ' WHERE id IN changed OR (parent_id IN changed AND anchor_link IS NOT NULL)' : ''}`, ids ? [JSON.stringify(ids)] : []);
  return rows.map(row => ({ id: row.id, title: row.title, parentNodeId: row.parent_id, priority: row.priority, enforcePriority: row.enforce_priority === 1,
    createdAt: row.created_at, deletedAt: row.deleted_at, kind: row.kind, shelvedAt: row.shelved_at,
    hasContent: row.has_content === 1, hasReveal: row.has_reveal === 1,
    anchorKind: parseStoredAnchorLink(row.anchor_link)?.kind ?? null }));
}
