import { normalizeFsrs7Card } from './fsrs7Card.js';
import { createFsrsReviewScheduler } from './fsrsScheduler.js';
import { historicalReviewInstant, requireReviewInstant } from './reviewTimestamp.js';
import { createReviewSchedulerParameters, getReviewSchedulerVersion, recordedScheduleParameters,
  type ReviewSchedulerSettings } from './settings.js';
import { createInitialSchedulerCard, mapGradeToRustRating, type SchedulerCard } from './types.js';

export interface ReviewEvent {
  op_id: string;
  reviewed_at: string;
  kind: 'review' | 'reset' | 'void';
  grade: number;
  voids_op_id: string | null;
  scheduler_version?: string;
}

/**
 * Events are immutable facts; snapshots never seed this calculation. Each review keeps the retention, maximum
 * interval and short-term choice recorded with it, so a later setting change cannot move it and devices holding
 * different settings agree. Events without them, and previewed candidates, use the given parameters.
 */
export function recomputeReview(events: readonly ReviewEvent[], parameters: ReviewSchedulerSettings, nodeId?: string): SchedulerCard | null {
  return replayReviewEvents(events, parameters, null, nodeId, historicalReviewInstant);
}

/** A browser import may carry an explicit pre-event profile; native replay always supplies null. */
export function replayReviewEventsFromBaseline(events: readonly ReviewEvent[], parameters: ReviewSchedulerSettings,
  baseline: SchedulerCard | null, nodeId?: string): SchedulerCard | null {
  return replayReviewEvents(events, parameters, baseline, nodeId, requireReviewInstant);
}

function replayReviewEvents(events: readonly ReviewEvent[], parameters: ReviewSchedulerSettings,
  baseline: SchedulerCard | null, nodeId: string | undefined, parseInstant: typeof historicalReviewInstant): SchedulerCard | null {
  const voids = new Set(events.filter(event => event.kind === 'void').map(event => event.voids_op_id));
  const ordered = events.map(event => ({ ...event, instant: parseInstant(event.reviewed_at, event.op_id) }))
    .sort((a, b) => a.instant - b.instant
    || (a.op_id < b.op_id ? -1 : a.op_id > b.op_id ? 1 : 0));
  let active = parameters;
  const scheduler = createFsrsReviewScheduler({ loadSettings: () => active,
    getSettingsVersion: getReviewSchedulerVersion, createParameters: createReviewSchedulerParameters });
  let card: SchedulerCard | null = baseline ? normalizeFsrs7Card(baseline) : null;
  for (const event of ordered) {
    if (event.kind === 'reset' && !voids.has(event.op_id)) card = null;
    if (event.kind !== 'review' || voids.has(event.op_id)) continue;
    const grade = event.grade;
    if (grade !== 1 && grade !== 2 && grade !== 3 && grade !== 4) throw new Error('invalid_review_grade');
    // Keep absolute scheduler timestamps. Local day-boundary display belongs to the consumer,
    // otherwise identical facts produce different persisted values in different time zones.
    const now = new Date(event.instant).toISOString();
    active = { ...parameters, ...recordedScheduleParameters(event.scheduler_version) };
    card = scheduler.grade({ card: card ?? createInitialSchedulerCard(now),
      ...(nodeId ? { nodeId } : {}), rating: mapGradeToRustRating(grade), now }).card;
  }
  return card;
}

/** Preview the candidate at its event time; persistence still projects the complete immutable history. */
export function previewReviewAt(events: readonly ReviewEvent[], parameters: ReviewSchedulerSettings,
  candidate: { grade: number; now: string; nodeId?: string }): SchedulerCard | null {
  const instant = requireReviewInstant(candidate.now);
  const history = events.filter(event => historicalReviewInstant(event.reviewed_at, event.op_id) <= instant);
  return recomputeReview([...history, { op_id: '~preview', kind: 'review', grade: candidate.grade,
    reviewed_at: candidate.now, voids_op_id: null }], parameters, candidate.nodeId);
}
