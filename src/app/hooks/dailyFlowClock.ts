import { resolveNextDayStart } from '../../../lib/core/review/reviewDayBoundary';
import { getCurrentReviewSchedulerSettings, subscribeReviewDayBoundary } from '../../features/settings/model/reviewSchedulerSettings';
import { getDemoRuntimeNowIso, subscribeDemoRuntimeState } from '../../shared/platform/runtime/demoRuntime';
import { subscribeRuntimeStateChanged } from '../../shared/platform/runtime/runtimeStateEvents';

const MIN_WAIT_MS = 1_000;
// A row is doable at its due instant; waking just after it keeps the next read from seeing it as still early.
const DUE_MARGIN_MS = 50;

type Listener = () => void;

const listeners = new Set<Listener>();
let nowIso: string | null = null;
let advancedAtMs = 0;
let wakeAtMs: number | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let releaseRuntime: (() => void) | null = null;

function clockNow() {
  if (nowIso === null) {
    nowIso = getDemoRuntimeNowIso();
    advancedAtMs = Date.now();
  }
  return nowIso;
}

function schedule() {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  if (!listeners.size) return;
  const clockMs = Date.parse(clockNow());
  // Flow days turn at the learning-day hour, not at midnight; a view may also name an earlier instant.
  const dayEndMs = resolveNextDayStart(new Date(clockMs), getCurrentReviewSchedulerSettings().newDayStartsAtHour).getTime();
  const target = wakeAtMs !== null && wakeAtMs > clockMs ? Math.min(wakeAtMs, dayEndMs) : dayEndMs;
  const elapsed = Date.now() - advancedAtMs;
  timer = setTimeout(advance, Math.max(MIN_WAIT_MS, target + DUE_MARGIN_MS - clockMs - elapsed));
}

function advance() {
  nowIso = getDemoRuntimeNowIso();
  advancedAtMs = Date.now();
  wakeAtMs = null;
  schedule();
  listeners.forEach(listener => listener());
}

// Timers can stop while the machine sleeps and the wall clock can be moved, so coming back always reads the time
// again. One return raises both focus and visibility; the second is dropped.
function catchUp() {
  const since = Date.now() - advancedAtMs;
  if (since >= 0 && since < MIN_WAIT_MS) return;
  advance();
}

function onVisibility() {
  if (document.visibilityState === 'visible') catchUp();
}

/**
 * Flow availability changes only when its data changes or a known instant passes, so the shared `now` moves
 * at those instants instead of on a fixed tick that would re-read Flow and re-render the workspace for nothing.
 */
export function subscribeDailyFlowClock(listener: Listener) {
  listeners.add(listener);
  if (listeners.size === 1) {
    clockNow();
    const releaseDemo = subscribeDemoRuntimeState(advance);
    const releaseDayHour = subscribeReviewDayBoundary(advance);
    const releaseResume = subscribeRuntimeStateChanged('system-resumed', catchUp);
    window.addEventListener('focus', catchUp);
    document.addEventListener('visibilitychange', onVisibility);
    releaseRuntime = () => {
      releaseDemo();
      releaseDayHour();
      releaseResume();
      window.removeEventListener('focus', catchUp);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    schedule();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    releaseRuntime?.();
    releaseRuntime = null;
    wakeAtMs = null;
    // The next first reader starts from the time it mounts, not from when the last one left.
    nowIso = null;
    schedule();
  };
}

export function getDailyFlowClockNow() {
  return clockNow();
}

/** A view read at the clock's current `now` names when time alone can next change it. */
export function requestDailyFlowClockWake(readAt: string, changeAt: string | undefined) {
  if (readAt !== nowIso) return;
  const at = changeAt ? Date.parse(changeAt) : Number.NaN;
  if (!Number.isFinite(at)) return;
  if (wakeAtMs !== null && wakeAtMs <= at) return;
  wakeAtMs = at;
  schedule();
}
