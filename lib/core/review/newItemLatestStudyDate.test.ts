import { expect, it } from 'vitest';

import { resolveLatestFirstStudyDate, type DatedDive, type StudyCapNode } from './newItemLatestStudyDate.js';
import { allocateNewItemReviewDueDates } from './newItemReviewSlots.js';

const now = new Date(2026, 9, 2, 12).toISOString();
const dayStart = (day: number) => new Date(2026, 9, day, 4).toISOString();
const allocate = (latestFirstStudyDate: string | null, batchSize = 4) => allocateNewItemReviewDueDates({
  batchSize, latestFirstStudyDate, newDayStartsAtHour: 4, newItemLoadBalancingDays: 7, nodes: [], now
});

it('keeps the balancing days without a cap or with a cap beyond them', () => {
  const uncapped = allocate(null, 8);
  expect(uncapped[0]).toBe(dayStart(3));
  expect(uncapped[6]).toBe(dayStart(9));
  expect(allocate('2026-11-20', 8)).toEqual(uncapped);
});

it('balances only between tomorrow and an enable date inside the window', () => {
  expect(allocate('2026-10-04')).toEqual([dayStart(3), dayStart(4), dayStart(3), dayStart(4)]);
});

it('schedules for today once the enable date has been reached', () => {
  expect(allocate('2026-10-02', 2)).toEqual([dayStart(2), dayStart(2)]);
  expect(allocate('2026-09-20', 1)).toEqual([dayStart(2)]);
});

const nodes: Record<string, StudyCapNode> = {
  folder: { kind: 'folder', parentNodeId: null },
  topic: { kind: 'topic', parentNodeId: 'folder' },
  excerpt: { kind: 'topic', parentNodeId: 'topic', anchorLink: { id: 'x' } },
  loose: { kind: 'folder', parentNodeId: null },
  trashed: { kind: 'topic', parentNodeId: null, deletedAt: now }
};
const dive = (source: string, targetDate: string | null, leadDays = 21): DatedDive =>
  ({ directSourceIds: [source], target: targetDate ? { targetDate, leadDays } : null });
const cap = (parentNodeId: string, ...dives: DatedDive[]) => resolveLatestFirstStudyDate({
  parentNodeId, dives, now, newDayStartsAtHour: 4, readNode: (id) => nodes[id]
});

it('takes the enable date of a dated Dive that contains the parent', () => {
  expect(cap('topic', dive('topic', '2026-11-10'))).toBe('2026-10-20');
  expect(cap('topic', dive('folder', '2026-11-10'))).toBe('2026-10-20');
  expect(cap('excerpt', dive('topic', '2026-11-10'))).toBe('2026-10-20');
});

it('takes the earliest enable date across Dives', () => {
  expect(cap('topic', dive('topic', '2026-11-10'), dive('folder', '2026-10-30'))).toBe('2026-10-09');
});

it('has no cap without a date, after expiry or outside the Dive', () => {
  expect(cap('topic', dive('topic', null))).toBeNull();
  expect(cap('topic', dive('topic', '2026-10-01'))).toBeNull();
  expect(cap('topic', dive('loose', '2026-11-10'))).toBeNull();
  // An item placed directly in a source folder is not a member of the Dive.
  expect(cap('folder', dive('folder', '2026-11-10'))).toBeNull();
  expect(cap('trashed', dive('trashed', '2026-11-10'))).toBeNull();
});
