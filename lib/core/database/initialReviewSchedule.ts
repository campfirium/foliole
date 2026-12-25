import { z } from 'zod';

import type { ReviewEvent } from '../review/recomputeReview.js';
import { createInitialSchedulerCard, type SchedulerCard } from '../review/types.js';
import type { DbPort } from '../sync/dbPort.js';

import type { DatabaseDriver } from './driver.js';
import type { NodeReviewPayload } from './nodeMutationPayloads.js';

export const IMPORTED_REVIEW_NODE_PREFIX = 'imported-review-node:';

const dueSchema = z.iso.datetime({ offset: true });
const STORE = 'UPDATE nodes SET initial_review_due = ? WHERE id = ? AND initial_review_due IS NULL';
const INITIALIZE = `INSERT INTO node_review
  (node_id, due, last_review_at, state, stability, difficulty, elapsed_days, scheduled_days, reps, lapses)
  SELECT ?, ?, NULL, 0, 0, 0, 0, 0, 0, 0 WHERE NOT EXISTS (SELECT 1 FROM review_log WHERE node_id = ?)
  ON CONFLICT(node_id) DO NOTHING`;

export function initialReviewDue(review: NodeReviewPayload | null | undefined) {
  return review && review.reps === 0 && review.state === 0 && review.lastReviewAt === null
    ? dueSchema.parse(review.due) : null;
}

export function initializeCreatedReviewSchedule(driver: DatabaseDriver, nodeId: string, review: NodeReviewPayload | null | undefined) {
  const due = initialReviewDue(review);
  if (!due) return;
  driver.execute(STORE, [due, nodeId]);
  driver.execute(INITIALIZE, [nodeId, due, nodeId]);
}

export async function initializeReceivedReviewSchedule(db: DbPort, nodeId: string, value: string | undefined) {
  if (value === undefined) return;
  const due = dueSchema.parse(value);
  const [node] = await db.query<{ initial_review_due: string | null }>('SELECT initial_review_due FROM nodes WHERE id = ?', [nodeId]);
  if (node?.initial_review_due && node.initial_review_due !== due && !nodeId.startsWith(IMPORTED_REVIEW_NODE_PREFIX)) {
    throw new Error('initial_review_schedule_conflict');
  }
  if (node?.initial_review_due !== due) {
    await db.run('UPDATE nodes SET initial_review_due = ? WHERE id = ?', [due, nodeId]);
  }
  await db.run(INITIALIZE, [nodeId, due, nodeId]);
  return node?.initial_review_due !== due;
}

type ScheduleEvent = Pick<ReviewEvent, 'kind' | 'op_id' | 'voids_op_id'>;

function hasActiveReset(events: readonly ScheduleEvent[]) {
  const voided = new Set(events.filter(event => event.kind === 'void').map(event => event.voids_op_id));
  return events.some(event => event.kind === 'reset' && !voided.has(event.op_id));
}

export function ungradedInitialReviewCard(due: string | null | undefined, events: readonly ScheduleEvent[]) {
  return due && !hasActiveReset(events) ? createInitialSchedulerCard(due) : null;
}

export const IMPORTED_REVIEW_OP_PREFIX = 'imported-review:';

export function projectInitialReviewDue(
  card: SchedulerCard | null, due: string | null | undefined, events: readonly ReviewEvent[]
) {
  if (!card) return ungradedInitialReviewCard(due, events);
  if (!due || hasActiveReset(events)) return card;
  const voided = new Set(events.filter(event => event.kind === 'void').map(event => event.voids_op_id));
  const actualReview = events.some(event => event.kind === 'review' &&
    !event.op_id.startsWith(IMPORTED_REVIEW_OP_PREFIX) && !voided.has(event.op_id));
  return actualReview ? card : { ...card, due };
}
