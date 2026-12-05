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
  const facts = (id: string) => {
    const node = snapshot.nodesById[id];
    if (!node?.review || trashed.has(id) || !isSchedulableFsrsNode(node, snapshot.nodesById)) return null;
    const reviewed = node.review.lastReviewAt;
    return { reviewedToday: Boolean(reviewed) && time.timestamp(reviewed!) >= day.start, readyAt: time.reviewDueAt(node, now) };
  };
  return {
    /** The instant a not-yet-due item becomes due, or null when a batch does not take it today. */
    coming(id: string) {
      const item = facts(id);
      return item && !item.reviewedToday && item.readyAt >= day.end ? item.readyAt : null;
    },
    /** The instant an item reviewed today returns for another try the same day, or null when it does not. */
    relearn(id: string) {
      const item = facts(id);
      return item?.reviewedToday && item.readyAt < day.end ? item.readyAt : null;
    }
  };
}

export function isDeepDiveItemReady(snapshot: DailyFlowLearningSnapshot, id: string, now: string,
  settings: DailyFlowSettings) {
  const readiness = deepDiveReadiness(snapshot, now, settings);
  if (readiness.coming(id) !== null) return true;
  const again = readiness.relearn(id);
  return again !== null && again <= Date.parse(now);
}

async function readDeepDiveState(db: Pick<DailyFlowStore, 'readDiveTarget'>, diveId: string, now: string,
  settings: DailyFlowSettings) {
  if (!db.readDiveTarget) return 'none';
  const today = resolveLearningDate(new Date(now), settings.newDayStartsAtHour);
  return deepDiveState(await db.readDiveTarget(diveId), today);
}

export async function isDeepDiveEnabled(db: Pick<DailyFlowStore, 'readDiveTarget'>, diveId: string, now: string,
  settings: DailyFlowSettings) {
  return await readDeepDiveState(db, diveId, now, settings) === 'enabled';
}

/**
 * What the target date adds to a checkpoint, once the regular rounds are clear. Deep dive is offered outside
 * reading-only, and again while a same-day retry is still to come; a passed date is reported in every mode.
 */
export async function withDiveTargetCheckpoint(db: Pick<DailyFlowStore, 'readDiveTarget'>, dive: DiveFlowCursor,
  now: string, settings: DailyFlowSettings) {
  const next = { ...dive };
  delete next.deepAvailable;
  delete next.targetExpired;
  if (!next.stop || next.phase === 'initial') return next;
  const state = await readDeepDiveState(db, next.id, now, settings);
  if (state === 'expired') next.targetExpired = true;
  const offered = next.phase !== 'deep' || next.stop === 'waiting';
  if (state === 'enabled' && offered && next.mode !== 'reading-only') next.deepAvailable = true;
  return next;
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
      const readyAt = readiness.coming(row.node_id);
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

async function readRelearnItems(db: DailyFlowStore, ids: readonly string[], now: string, settings: DailyFlowSettings) {
  if (!ids.length) return [];
  const readiness = deepDiveReadiness(await db.scopedLearningSnapshot([...ids]), now, settings);
  return ids.flatMap(id => {
    const dueAt = readiness.relearn(id);
    return dueAt === null ? [] : [{ id, dueAt }];
  }).sort((a, b) => a.dueAt - b.dueAt);
}

async function findReadyIndex(db: DailyFlowStore, batch: readonly string[], from: number, members: ReadonlySet<string>,
  now: string, settings: DailyFlowSettings) {
  for (let start = from; start < batch.length; start += CHUNK_SIZE) {
    const ids = batch.slice(start, start + CHUNK_SIZE).filter(id => members.has(id));
    if (!ids.length) continue;
    const snapshot = await db.scopedLearningSnapshot(ids);
    const found = ids.find(id => isDeepDiveItemReady(snapshot, id, now, settings));
    if (found) return batch.indexOf(found, start);
  }
  return -1;
}

/** The next card of the batch, moving on to the following day's batch once this one is used up. */
async function nextBatchCard(db: DailyFlowStore, dive: DiveFlowCursor, batch: string[], memberIds: readonly string[],
  now: string, settings: DailyFlowSettings) {
  const members = new Set(memberIds);
  const index = await findReadyIndex(db, batch, dive.position, members, now, settings);
  if (index >= 0) return { batch, index };
  // A batch computed just now was empty because no coming day has anything left.
  const following = dive.memberIds ? await readDeepDiveBatch(db, memberIds, now, settings) : [];
  if (!following.length) return { batch, index };
  return { batch: following, index: await findReadyIndex(db, following, 0, members, now, settings) };
}

/**
 * Moves along the batch fixed on entry; the batch is computed only when the cursor has none or has used it up.
 * A card graded in deep dive that is due again today is put back in front once its time arrives.
 */
export async function selectDeepDiveCursor(db: DailyFlowStore, dive: DiveFlowCursor, memberIds: readonly string[],
  now: string, settings: DailyFlowSettings) {
  const batch = dive.memberIds ?? await readDeepDiveBatch(db, memberIds, now, settings);
  const left = dive.position ? batch[dive.position - 1] : undefined;
  const watched = new Set([...dive.relearnIds ?? [], ...(left ? [left] : [])]);
  const again = await readRelearnItems(db, memberIds.filter(id => watched.has(id)), now, settings);
  const due = again.find(item => item.dueAt <= Date.parse(now));
  let moved: { batch: string[]; index: number };
  if (due) moved = { batch: [...batch.slice(0, dive.position), due.id, ...batch.slice(dive.position)], index: dive.position };
  else moved = await nextBatchCard(db, dive, batch, memberIds, now, settings);
  const current = moved.index < 0 ? null : moved.batch[moved.index]!;
  const relearnIds = again.map(item => item.id).filter(id => id !== current);
  const hasWork = dive.hasWork || Boolean(current);
  const next: DiveFlowCursor = { ...dive, memberIds: moved.batch, limit: moved.batch.length, hasWork,
    position: current ? moved.index + 1 : moved.batch.length,
    stop: current ? null : relearnIds.length ? 'waiting' : hasWork ? 'finished' : 'empty' };
  delete next.relearnIds;
  if (relearnIds.length) next.relearnIds = relearnIds;
  return { dive: next, current };
}
