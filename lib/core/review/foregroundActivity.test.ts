import { afterEach, describe, expect, it } from 'vitest';

import { calculateReviewStepElapsedMs, setFlowActiveTimeSource } from '../flow/flowSessionProgress.js';

import { ForegroundActivityLog } from './foregroundActivity.js';

const at = new Date('2026-10-04T12:00:00.000Z').getTime();
const iso = (offsetMs: number) => new Date(at + offsetMs).toISOString();
const session = (startedAt: string) => ({ currentItemStartedAt: startedAt, currentNodeId: 'a', isAnswerRevealed: false, queueNodeIds: [], totalNodeCount: 1 });

afterEach(() => setFlowActiveTimeSource(null));

describe('foreground activity log', () => {
  it('counts only the foreground parts of a window, including the span still open', () => {
    const log = new ForegroundActivityLog();
    log.setActive(true, at); log.setActive(true, at + 5_000);
    log.setActive(false, at + 10_000); log.setActive(false, at + 20_000);
    log.setActive(true, at + 3_600_000);
    expect(log.activeMsBetween(at, at + 3_605_000, at + 3_605_000)).toBe(15_000);
    expect(log.activeMsBetween(at + 4_000, at + 3_602_000, at + 3_605_000)).toBe(8_000);
  });

  it('drops spans after a clock that moved backwards instead of counting them twice', () => {
    const log = new ForegroundActivityLog();
    log.setActive(true, at); log.setActive(false, at + 60_000);
    log.setActive(true, at + 10_000); log.setActive(false, at + 20_000);
    expect(log.activeMsBetween(at, at + 60_000, at + 60_000)).toBe(10_000);
  });

  it('forgets spans older than the retention window', () => {
    const log = new ForegroundActivityLog(60_000);
    log.setActive(true, at); log.setActive(false, at + 10_000);
    log.setActive(true, at + 200_000); log.setActive(false, at + 210_000);
    expect(log.activeMsBetween(at, at + 210_000, at + 210_000)).toBe(10_000);
  });
});

describe('study step time', () => {
  it('leaves away time out of a step once the runtime records foreground activity', () => {
    const log = new ForegroundActivityLog();
    log.setActive(true, at); log.setActive(false, at + 30_000);
    log.setActive(true, at + 7_200_000);
    expect(calculateReviewStepElapsedMs(session(iso(0)), iso(7_210_000))).toBe(7_210_000);
    setFlowActiveTimeSource((from, to) => log.activeMsBetween(from, to, at + 7_210_000));
    expect(calculateReviewStepElapsedMs(session(iso(0)), iso(7_210_000))).toBe(40_000);
  });

  it('never exceeds the wall-clock step', () => {
    setFlowActiveTimeSource(() => 999_999);
    expect(calculateReviewStepElapsedMs(session(iso(0)), iso(5_000))).toBe(5_000);
  });
});
