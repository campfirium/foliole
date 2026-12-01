import { expect, it } from 'vitest';

import { SYNC_GROUP_UNKNOWN_JOINED_AT } from './syncGroupContract.js';
import {
  coverCompletedSyncGroupRound,
  emptySyncGroupCoverage,
  isSyncGroupCoveragePayload,
  isSyncGroupMemberExpired,
  mergeSyncGroupCoverage,
  syncGroupCoverageLine
} from './syncGroupCoverageContract.js';

const T1 = '2026-10-01T00:00:00.000Z';
const T2 = '2026-10-02T00:00:00.000Z';
const T3 = '2026-10-03T00:00:00.000Z';

it('advances the group line only when every member owns every other member up to it', () => {
  const members = ['desktop', 'laptop', 'phone'];
  let desktop = coverCompletedSyncGroupRound(emptySyncGroupCoverage(''), 'desktop', 'laptop', T1);
  expect(syncGroupCoverageLine(desktop, members)).toBeNull();
  // The phone only ever talks to the desktop; the laptop learns about it through the desktop.
  desktop = coverCompletedSyncGroupRound(desktop, 'desktop', 'phone', T2);
  expect(syncGroupCoverageLine(desktop, members)).toBeNull();
  desktop = coverCompletedSyncGroupRound(desktop, 'desktop', 'laptop', T3);
  expect(desktop.cells.laptop?.phone).toBe(T2);
  expect(desktop.cells.phone?.laptop).toBe(T1);
  expect(syncGroupCoverageLine(desktop, members)).toBe(T1);
  expect(syncGroupCoverageLine(desktop, ['desktop', 'laptop'])).toBe(T3);
});

it('merges cells forward and ignores coverage collected before another group restore', () => {
  const local = coverCompletedSyncGroupRound(emptySyncGroupCoverage('restore-a'), 'a', 'b', T2);
  const older = coverCompletedSyncGroupRound(emptySyncGroupCoverage('restore-a'), 'a', 'b', T1);
  expect(mergeSyncGroupCoverage(local, older).cells.a?.b).toBe(T2);
  const newer = coverCompletedSyncGroupRound(emptySyncGroupCoverage('restore-a'), 'b', 'c', T3);
  expect(mergeSyncGroupCoverage(local, newer).cells.b?.c).toBe(T3);
  const otherRestore = coverCompletedSyncGroupRound(emptySyncGroupCoverage('restore-b'), 'b', 'c', T3);
  expect(mergeSyncGroupCoverage(local, otherRestore)).toEqual(local);
});

it('validates coverage carried in member state', () => {
  expect(isSyncGroupCoveragePayload({ basis: '', cells: { a: { b: T1 } } })).toBe(true);
  expect(isSyncGroupCoveragePayload({ basis: '', cells: { a: { a: T1 } } })).toBe(false);
  expect(isSyncGroupCoveragePayload({ basis: '', cells: { a: { b: 'yesterday' } } })).toBe(false);
  expect(isSyncGroupCoveragePayload({ cells: {} })).toBe(false);
});

it('expires only a member the rest of the group left behind by more than 90 days', () => {
  const day = (offset: number) => new Date(Date.parse('2026-10-01T00:00:00.000Z') + offset * 86_400_000).toISOString();
  let coverage = coverCompletedSyncGroupRound(emptySyncGroupCoverage(''), 'desktop', 'phone', day(0));
  // Two devices that both went quiet: neither can be told apart, so neither expires.
  expect(isSyncGroupMemberExpired(coverage, 'phone', day(0))).toBe(false);
  expect(isSyncGroupMemberExpired(coverage, 'desktop', day(0))).toBe(false);
  coverage = coverCompletedSyncGroupRound(coverage, 'desktop', 'laptop', day(89));
  expect(isSyncGroupMemberExpired(coverage, 'phone', day(0))).toBe(false);
  coverage = coverCompletedSyncGroupRound(coverage, 'desktop', 'laptop', day(91));
  expect(isSyncGroupMemberExpired(coverage, 'phone', day(0))).toBe(true);
  expect(isSyncGroupMemberExpired(coverage, 'desktop', day(0))).toBe(false);
  // A member that never completed a round counts from when it joined.
  expect(isSyncGroupMemberExpired(coverage, 'tablet', day(80))).toBe(false);
  expect(isSyncGroupMemberExpired(coverage, 'tablet', day(0))).toBe(true);
  // Without any date it is not known to be behind.
  expect(isSyncGroupMemberExpired(coverage, 'tablet', SYNC_GROUP_UNKNOWN_JOINED_AT)).toBe(false);
});
