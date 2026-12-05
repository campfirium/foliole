import { deepDiveState, resolveLearningDate } from '../nodes/diveTarget.js';
import { orderFsrsReviewNodes } from '../review/queue/reviewQueuePlanner.js';
import { isSchedulableFsrsNode } from '../review/queue/reviewQueuePlannerCandidates.js';
import { createReviewQueueTimeInput } from '../review/queue/reviewQueueTimeInput.js';
import { resolveCurrentDayStart, resolveNextDayStart } from '../review/reviewDayBoundary.js';
import { activeReviewDayWindow } from '../review/reviewReadiness.js';
import type { DbPort } from '../sync/dbPort.js';

import type { DailyFlowLearningSnapshot, DailyFlowSettings } from './dailyFlowContract.js';
import type { DiveFlowCursor } from './dailyFlowSession.js';
import type { DailyFlowStore } from './dailyFlowStore.js';

const DAY_MS = 86_400_000;
const CHUNK_SIZE = 32;

export type DeepDiveDueRange = { from: string; before?: string; reviewedBefore: string; limit?: number };
export type DeepDiveDueRow = { node_id: string; due: string };

/** Members' stored due times, read by primary key so the rest of the library is never scanned. */
export function readDeepDiveDueRows(db: DbPort, memberIds: readonly string[], range: DeepDiveDueRange) {
  return db.query<DeepDiveDueRow>(`SELECT r.node_id, r.due FROM json_each(?) m CROSS JOIN node_review r ON r.node_id = m.value
    WHERE julianday(r.due) >= julianday(?) ${range.before ? 'AND julianday(r.due) < julianday(?)' : ''}
    AND (r.last_review_at IS NULL OR julianday(r.last_review_at) < julianday(?))
    ORDER BY julianday(r.due), r.node_id LIMIT ?`,
  [JSON.stringify(memberIds), range.from, ...(range.before ? [range.before] : []), range.reviewedBefore, range.limit ?? -1]);
}

function learningDay(now: string, settings: DailyFlowSettings) {
  const window = activeReviewDayWindow(settings.dayWindow, now);
  return { window,
    start: window ? Date.parse(window.start) : resolveCurrentDayStart(new Date(now), settings.newDayStartsAtHour).getTime(),
    end: window ? Date.parse(window.end) : resolveNextDayStart(new Date(now), settings.newDayStartsAtHour).getTime() };
}

function deepDiveReadiness(snapshot: DailyFlowLearningSnapshot, now: string, settings: DailyFlowSettings) {
  const day = learningDay(now, settings);
  const time = createReviewQueueTimeInput(settings.newDayStartsAtHour, settings.newDayStartsAtHour, day.window);
  const trashed = new Set(snapshot.trashedNodeIds);
  /** The instant a not-yet-due item becomes due, or null when deep dive does not take it today. */
  return (id: string) => {
    const node = snapshot.nodesById[id];
    if (!node?.review || trashed.has(id) || !isSchedulableFsrsNode(node, snapshot.nodesById)) return null;
    const reviewed = node.review.lastReviewAt;
    if (reviewed && time.timestamp(reviewed) >= day.start) return null;
    const readyAt = time.reviewDueAt(node, now);
    return readyAt >= day.end ? readyAt : null;
  };
}

export function isDeepDiveItemReady(snapshot: DailyFlowLearningSnapshot, id: string, now: string,
  settings: DailyFlowSettings) {
  return deepDiveReadiness(snapshot, now, settings)(id) !== null;
}

export async function isDeepDiveEnabled(db: Pick<DailyFlowStore, 'readDiveTarget'>, diveId: string, now: string,
  settings: DailyFlowSettings) {
  if (!db.readDiveTarget) return false;
  const today = resolveLearningDate(new Date(now), settings.newDayStartsAtHour);
  return deepDiveState(await db.readDiveTarget(diveId), today) === 'enabled';
}

/** The items of the earliest coming learning day that still has any, in review order. */
export async function readDeepDiveBatch(db: DailyFlowStore, memberIds: readonly string[], now: string,
  settings: DailyFlowSettings): Promise<string[]> {
  if (!db.readDeepDiveDue || !memberIds.length) return [];
  const day = learningDay(now, settings);
  const reviewedBefore = new Date(day.start).toISOString();
  // A day-scale review due tomorrow may be stored earlier than the start of tomorrow's learning day.
  let from = day.end - DAY_MS;
  for (;;) {
    const range = { from: new Date(from).toISOString(), reviewedBefore };
    const [first] = await db.readDeepDiveDue(memberIds, { ...range, limit: 1 });
    if (!first) return [];
    // Stored due times of one learning day lie well within three days of each other.
    const until = Date.parse(first.due) + 3 * DAY_MS;
    const rows = await db.readDeepDiveDue(memberIds, { ...range, from: first.due, before: new Date(until).toISOString() });
    const snapshot = await db.scopedLearningSnapshot(rows.map(row => row.node_id));
    const readiness = deepDiveReadiness(snapshot, now, settings);
    const found = rows.flatMap(row => {
      const readyAt = readiness(row.node_id);
      return readyAt === null ? [] : [{ id: row.node_id, due: Date.parse(row.due),
        day: resolveLearningDate(new Date(readyAt), settings.newDayStartsAtHour) }];
    });
    if (!found.length) from = until;
    // Unavailable entries held the range back; read again from the first available one.
    else if (found[0]!.due - Date.parse(first.due) > DAY_MS) from = found[0]!.due;
    else {
      const earliest = found.reduce((value, entry) => entry.day < value ? entry.day : value, found[0]!.day);
      const batch = found.filter(entry => entry.day === earliest).map(entry => entry.id).sort();
      return orderFsrsReviewNodes({ ...snapshot, nodeOrder: batch, now, pushQueueRules: settings.pushQueue,
        newDayStartsAtHour: settings.newDayStartsAtHour, readingDayStartsAtHour: settings.newDayStartsAtHour,
        ...(day.window ? { dayWindow: day.window } : {}) });
    }
  }
}

/** Moves along the batch fixed on entry; the batch is computed only when the cursor has none yet. */
export async function selectDeepDiveCursor(db: DailyFlowStore, dive: DiveFlowCursor, memberIds: readonly string[],
  now: string, settings: DailyFlowSettings) {
  const batch = dive.memberIds ?? await readDeepDiveBatch(db, memberIds, now, settings);
  const members = new Set(memberIds);
  let current: string | null = null;
  for (let start = dive.position; !current && start < batch.length; start += CHUNK_SIZE) {
    const ids = batch.slice(start, start + CHUNK_SIZE).filter(id => members.has(id));
    if (!ids.length) continue;
    const snapshot = await db.scopedLearningSnapshot(ids);
    current = ids.find(id => isDeepDiveItemReady(snapshot, id, now, settings)) ?? null;
  }
  const hasWork = dive.hasWork || Boolean(current);
  const next: DiveFlowCursor = { ...dive, memberIds: batch, limit: batch.length, hasWork,
    position: current ? batch.indexOf(current) + 1 : batch.length,
    stop: current ? null : hasWork ? 'finished' : 'empty' };
  return { dive: next, current };
}
