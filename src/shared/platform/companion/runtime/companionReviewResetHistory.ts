import { INSERT_REVIEW_EVENT_SQL, UNVOIDED_EVENT_PREDICATE } from '../../../../../lib/core/database/reviewLogRecord';
import { recomputeNodeReviewWithDb } from '../../../../../lib/core/database/reviewProjection';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { createCompanionUuid } from '../../companionUuid';

export interface CompanionReviewReset { nodeId: string; opId: string }

// A redo records a new reset named after the first one, so the saved history entry still finds it.
const ACTIVE_RESETS = `SELECT r.op_id FROM review_log r WHERE r.node_id = ? AND r.kind = 'reset'
  AND (r.op_id = ? OR substr(r.op_id, 1, length(?)) = ?) AND ${UNVOIDED_EVENT_PREDICATE}`;

async function insertEvent(db: DbPort, event: { opId: string; hostName: string; nodeId: string; at: string; voids: string | null }) {
  await db.run(INSERT_REVIEW_EVENT_SQL, [event.opId, event.opId, event.hostName, event.nodeId, 0, '', event.at,
    event.voids ? 'void' : 'reset', event.voids]);
}

/** Records the same reset facts as the desktop Relearn. The caller owns the transaction. */
export async function recordCompanionReviewResets(db: DbPort, nodeIds: readonly string[], hostName: string, at: string) {
  const resets: CompanionReviewReset[] = [];
  for (const nodeId of nodeIds) {
    const opId = `reset:${hostName}:${nodeId}:${createCompanionUuid()}`;
    await insertEvent(db, { opId, hostName, nodeId, at, voids: null });
    await recomputeNodeReviewWithDb(db, nodeId);
    resets.push({ nodeId, opId });
  }
  return resets;
}

/** Review facts are never removed: undo voids the reset, redo records it again. */
export async function replayCompanionReviewResets(db: DbPort, resets: readonly CompanionReviewReset[],
  mode: 'undo' | 'redo', hostName: string) {
  const at = new Date().toISOString();
  for (const { nodeId, opId } of resets) {
    const prefix = `${opId}:redo:`;
    if (mode === 'redo') {
      await insertEvent(db, { opId: `${prefix}${createCompanionUuid()}`, hostName, nodeId, at, voids: null });
    } else {
      const active = await db.query<{ op_id: string }>(ACTIVE_RESETS, [nodeId, opId, prefix, prefix]);
      for (const reset of active) {
        await insertEvent(db, { opId: `void:${reset.op_id}`, hostName, nodeId, at, voids: reset.op_id });
      }
    }
    await recomputeNodeReviewWithDb(db, nodeId);
  }
}
