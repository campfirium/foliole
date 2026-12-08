import { expect, it } from 'vitest';

import type { Node } from '../../nodes/model/nodeTypes';

import { projectDemoReviewCalendar, readDemoForegroundTime } from './demoReviewCalendar';

const node = (patch: Partial<Node> & Pick<Node, 'id' | 'kind'>): Node => ({
  parentNodeId: null, title: patch.id, content: 'text', reveal: null,
  createdAt: '2026-11-01T12:00:00.000Z', updatedAt: '2026-11-01T12:00:00.000Z', ...patch
});
const review = (due: string, lastReviewAt: string | null) => ({
  due, lastReviewAt, state: 2 as const, stability: 3, difficulty: 5, elapsedDays: 1, scheduledDays: 3, reps: 2, lapses: 0
});
const reading = (lastHandledAt: string, nextAt: string) => ({
  intervalDurationMs: 0, intervalGrowthFactor: 1.5, lastHandledAt, nextAt, priority: 5, readingPosition: 0, repetitionCount: 1, state: 'active' as const
});

it('projects the Demo workspace into handled and scheduled calendar days', () => {
  const calendar = projectDemoReviewCalendar({
    item: node({ id: 'item', kind: 'item', review: review('2026-12-10T12:00:00.000Z', '2026-12-05T12:00:00.000Z') }),
    topic: node({ id: 'topic', kind: 'topic', reading: reading('2026-12-06T12:00:00.000Z', '2026-12-01T12:00:00.000Z') }),
    gone: node({ id: 'gone', kind: 'item', deletedAt: '2026-12-01T00:00:00.000Z', review: review('2026-12-10T12:00:00.000Z', null) })
  }, { from: '2026-11-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z', now: '2026-12-08T12:00:00.000Z', libraryScope: 'browser-workspace' });
  expect(calendar.days.map((day) => [day.day, day.items, day.topics])).toEqual([['2026-12-05', 1, 0], ['2026-12-06', 0, 1]]);
  // The overdue topic counts today; the item counts on its due day.
  expect(calendar.scheduledDays.map((day) => [day.day, day.items, day.topics])).toEqual([['2026-12-08', 0, 1], ['2026-12-10', 1, 0]]);
});

it('reports the time this Demo page has been open today', () => {
  const later = new Date(Date.now() + 60_000);
  const time = readDemoForegroundTime({ fromDay: '2000-01-01', toDay: '2999-01-01' }, later);
  expect(time.totalDurationMs).toBeGreaterThanOrEqual(60_000);
  expect(time.days).toHaveLength(1);
});
