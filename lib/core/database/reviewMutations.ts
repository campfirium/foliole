import { requireReviewInstant } from '../review/reviewTimestamp.js';

import type { DatabaseDriver } from './driver.js';
import { saveNodeReadingStateWithSync } from './nodeReadingSyncState.js';
import { INSERT_REVIEW_EVENT_SQL } from './reviewLogRecord.js';
import { readNodeReviewParameters, recomputeNodeReview, recordedSchedulerVersion } from './reviewProjection.js';
import { readStoredReviewCard } from './storedReviewCard.js';

interface ReviewCardSnapshot {
  due: string;
  last_review: string | null;
  state: 0 | 1 | 2 | 3;
  stability: number;
  stabilityFast?: number | undefined;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
}

export interface ApplyReviewGradeInput {
  opId?: string;
  nodeId: string;
  grade: 1 | 2 | 3 | 4;
  reviewedAt: string;
  schedulerVersion: string;
  cardBefore: ReviewCardSnapshot;
  cardAfter: ReviewCardSnapshot;
}

export interface ReviewMutationContext {
  hostName: string;
  createId: () => string;
}

function toReviewLogParams(input: ApplyReviewGradeInput, context: ReviewMutationContext, opId: string, logId: string,
  schedulerVersion: string) {
  return [
    logId,
    opId,
    context.hostName,
    input.nodeId,
    input.grade,
    schedulerVersion,
    input.reviewedAt,
    'review',
    null
  ] as const;
}

export function applyReviewGrade(
  driver: DatabaseDriver,
  input: ApplyReviewGradeInput,
  context: ReviewMutationContext
) {
  const insertReviewLogStatement = driver.prepare(INSERT_REVIEW_EVENT_SQL);
  const opId = input.opId ?? context.createId();
  return driver.transaction(() => {
    const existing = driver.queryOne<{ node_id: string; grade: number; reviewed_at: string }>(
      'SELECT node_id, grade, reviewed_at FROM review_log WHERE op_id = ?', [opId]);
    if (existing) {
      if (existing.node_id !== input.nodeId || existing.grade !== input.grade || existing.reviewed_at !== input.reviewedAt) {
        throw new Error('review_op_mismatch');
      }
      return readStoredReviewCard(driver, input.nodeId);
    }
    requireReviewInstant(input.reviewedAt, opId);
    const logId = context.createId();
    const parameters = readNodeReviewParameters(driver, input.nodeId);
    insertReviewLogStatement.run(toReviewLogParams(input, context, opId, logId, recordedSchedulerVersion(parameters)));
    return recomputeNodeReview(driver, input.nodeId, parameters);
  });
}

export function resetNodeReviewState(
  driver: DatabaseDriver,
  nodeId: string,
  context: { deletedAt: string; hostName: string }
): void {
  driver.transaction(() => {
    const opId = `reset:${context.hostName}:${nodeId}:${context.deletedAt}`;
    if (driver.queryOne('SELECT 1 FROM review_log WHERE op_id = ?', [opId])) return;
    requireReviewInstant(context.deletedAt, opId);
    driver.prepare(`UPDATE nodes SET shelved_at = NULL, updated_at = ?,
      last_modified_by_host_name = ?, sync_dirty = 1
      WHERE id = ? AND shelved_at IS NOT NULL`).run([context.deletedAt, context.hostName, nodeId]);
    const dismissedItem = driver.queryOne(`SELECT 1 FROM node_reading r JOIN nodes n ON n.id = r.node_id
      WHERE r.node_id = ? AND r.state = 'dismissed' AND n.kind = 'item'`, [nodeId]);
    if (dismissedItem) {
      saveNodeReadingStateWithSync(driver, { nodeId, reading: null, hostName: context.hostName, updatedAt: context.deletedAt });
    }
    driver.prepare(INSERT_REVIEW_EVENT_SQL).run([
      opId, opId, context.hostName, nodeId, 0, '', context.deletedAt, 'reset', null
    ]);
    recomputeNodeReview(driver, nodeId);
  });
}
