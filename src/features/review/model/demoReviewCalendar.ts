import { reviewCalendarDayKey } from '../../../../lib/core/review/reviewCalendarDates';
import { resolveReadingAvailableAt, resolveStoredReviewDueAt } from '../../../../lib/core/review/reviewDayBoundary';
import type { ForegroundTimeHistory, ForegroundTimeHistoryArgs } from '../../../../lib/platform/nativeForegroundTimeContract';
import type { NativeReviewCalendar, NativeReviewCalendarArgs, NativeReviewCalendarDay } from '../../../../lib/platform/nativeReviewCalendarContract';
import type { Node } from '../../nodes/model/nodeTypes';
import { getCurrentReviewSchedulerSettings } from '../../settings/model/reviewSchedulerSettings';

type Bucket = 'items' | 'topics';

/** Desktop reads these counts from its database; the web Demo projects them from the sample workspace in memory. */
export function projectDemoReviewCalendar(nodesById: Record<string, Node>, args: NativeReviewCalendarArgs): NativeReviewCalendar {
  const hour = getCurrentReviewSchedulerSettings().newDayStartsAtHour;
  const today = reviewCalendarDayKey(new Date(args.now), hour);
  const from = reviewCalendarDayKey(new Date(args.from), hour);
  const to = reviewCalendarDayKey(new Date(args.to), hour);
  const scheduled = new Map<string, NativeReviewCalendarDay>();
  const history = new Map<string, NativeReviewCalendarDay>();
  const add = (days: Map<string, NativeReviewCalendarDay>, day: string, bucket: Bucket) => {
    const entry = days.get(day) ?? { day, items: 0, topics: 0 };
    entry[bucket] = (entry[bucket] ?? 0) + 1;
    days.set(day, entry);
  };
  const dayOf = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? null : reviewCalendarDayKey(date, hour);
  };

  for (const node of Object.values(nodesById)) {
    if (node.anchorLink?.kind === 'image-excerpt') continue;
    const scope = resolveAncestorScope(nodesById, node);
    if (scope.deleted) continue;
    const handled = node.kind === 'item' ? node.review?.lastReviewAt : node.reading?.lastHandledAt;
    const handledDay = handled ? dayOf(handled) : null;
    const bucket: Bucket = node.kind === 'item' ? 'items' : 'topics';
    if (handledDay && handledDay < today && handledDay >= from && handledDay < to && (node.kind === 'item' || node.kind === 'topic')) {
      add(history, handledDay, bucket);
    }
    const available = resolveScheduledAt(node, hour, scope.shelved);
    const dueDay = available ? dayOf(available) : null;
    if (dueDay) add(scheduled, dueDay < today ? today : dueDay, bucket);
  }

  const sorted = (days: Map<string, NativeReviewCalendarDay>) => [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
  return { days: sorted(history), topicCoverageFrom: from, scheduledDays: sorted(scheduled) };
}

function resolveScheduledAt(node: Node, hour: number, shelved: boolean) {
  if (node.kind === 'item') {
    if (node.reading?.state === 'dismissed') return null;
    return resolveStoredReviewDueAt({
      due: node.review?.due ?? node.createdAt,
      scheduledDays: node.review?.scheduledDays ?? 0,
      newDayStartsAtHour: hour
    });
  }
  if (node.kind !== 'topic' || shelved || !node.reading || node.reading.state !== 'active') return null;
  if (!node.bodyBlobHash && !node.content.trim()) return null;
  return resolveReadingAvailableAt({ lastHandledAt: node.reading.lastHandledAt, nextAt: node.reading.nextAt, newDayStartsAtHour: hour });
}

function resolveAncestorScope(nodesById: Record<string, Node>, node: Node) {
  let deleted = false;
  let shelved = false;
  const seen = new Set<string>();
  for (let current: Node | undefined = node; current && !seen.has(current.id); current = current.parentNodeId ? nodesById[current.parentNodeId] : undefined) {
    seen.add(current.id);
    if (current.deletedAt) deleted = true;
    if (current.shelvedAt) shelved = true;
  }
  return { deleted, shelved };
}

// The Demo has no usage recorder, so it reports the time this page has been open today.
const demoPageOpenedAt = Date.now();

export function readDemoForegroundTime(args: ForegroundTimeHistoryArgs, now = new Date()): ForegroundTimeHistory {
  const hour = getCurrentReviewSchedulerSettings().newDayStartsAtHour;
  const today = reviewCalendarDayKey(now, hour);
  const durationMs = Math.max(0, now.getTime() - demoPageOpenedAt);
  const inRange = today >= args.fromDay && today < args.toDay;
  return { coverageFrom: today, totalDurationMs: inRange ? durationMs : 0, days: inRange ? [{ day: today, durationMs }] : [] };
}
