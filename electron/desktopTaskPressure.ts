import { appendBootEvent } from './ipc/boot.js';

const PRESSURE_DRIFT_MS = 50;
const STABLE_SAMPLE_COUNT = 3;
const PROBE_INTERVAL_MS = 250;
const STALL_LOG_DRIFT_MS = 1000;

let pressured = false;
let stableSamples = 0;
let probe: ReturnType<typeof setTimeout> | null = null;
const reliefListeners = new Set<() => void>();

export function reportDesktopTaskResponsiveness(driftMs: number) {
  if (driftMs > PRESSURE_DRIFT_MS) {
    pressured = true;
    stableSamples = 0;
    armRecoveryProbe();
    return;
  }
  if (!pressured) return;
  stableSamples += 1;
  if (stableSamples < STABLE_SAMPLE_COUNT) return;
  pressured = false;
  stableSamples = 0;
  clearRecoveryProbe();
  const waiting = [...reliefListeners];
  reliefListeners.clear();
  for (const listener of waiting) listener();
}

/** A delay measured where main-thread work resumes; there is no standing sampler. */
export function recordDesktopTaskDelay(driftMs: number, intervalMs: number) {
  if (driftMs >= STALL_LOG_DRIFT_MS) writeResponsiveEvent(driftMs, intervalMs);
  reportDesktopTaskResponsiveness(driftMs);
}

/** Gives up the main thread once; heavy maintenance also measures how late it got it back and waits out pressure. */
export async function yieldDesktopTask(now: () => number, heavySignal: AbortSignal | null) {
  const yieldedAt = heavySignal ? now() : 0;
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (!heavySignal) return;
  recordSlowDelay(Math.max(0, now() - yieldedAt));
  await waitForDesktopTaskPressureRelief(heavySignal);
  // Due at once, so it fires late only if the next chunk holds the thread; a chunk waiting on I/O lets it through.
  measureAfter(0, recordSlowDelay);
}

// A single prompt sample proves nothing about recovery; only the probe counts calm ones.
function recordSlowDelay(driftMs: number) {
  if (driftMs > PRESSURE_DRIFT_MS) recordDesktopTaskDelay(driftMs, 0);
}

/** One sample after startup follow-up work is queued: startup budgets read the first `app_responsive`. */
export function sampleDesktopStartupResponsiveness() {
  measureAfter(PROBE_INTERVAL_MS, (driftMs) => {
    writeResponsiveEvent(driftMs, PROBE_INTERVAL_MS);
    reportDesktopTaskResponsiveness(driftMs);
  });
}

export function isDesktopTaskUnderPressure() {
  return pressured;
}

export function waitForDesktopTaskPressureRelief(signal: AbortSignal) {
  // An abort that already happened raises no further event.
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  if (!pressured) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onRelief = () => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    };
    const onAbort = () => {
      reliefListeners.delete(onRelief);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    reliefListeners.add(onRelief);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function resetDesktopTaskPressureForTests() {
  pressured = false;
  stableSamples = 0;
  clearRecoveryProbe();
  reliefListeners.clear();
}

// Recovery has no event, so it is sampled only from the moment pressure is seen until it clears.
function armRecoveryProbe() {
  if (probe) return;
  probe = measureAfter(PROBE_INTERVAL_MS, (driftMs) => {
    probe = null;
    recordDesktopTaskDelay(driftMs, PROBE_INTERVAL_MS);
    if (pressured) armRecoveryProbe();
  });
}

function clearRecoveryProbe() {
  if (probe) clearTimeout(probe);
  probe = null;
}

function measureAfter(delayMs: number, measured: (driftMs: number) => void) {
  const armedAt = Date.now();
  return setTimeout(() => measured(Math.max(0, Date.now() - armedAt - delayMs)), delayMs);
}

function writeResponsiveEvent(driftMs: number, intervalMs: number) {
  void appendBootEvent('app_responsive', { driftMs, intervalMs }).catch((error) => {
    console.error('[desktop-task] responsiveness boot event failed', error);
  });
}
