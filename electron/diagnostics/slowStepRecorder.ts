import { appendDiagnosticLog } from './diagnosticLog.js';

const SLOW_TOTAL_MS = 500;

/** Times the steps of one operation and keeps a record only when the whole of it was slow. */
export function createSlowStepRecorder(event: string, now: () => number = () => performance.now()) {
  const startedAt = now();
  let previous = startedAt;
  const steps: Record<string, number> = {};
  return {
    step(name: string) {
      const at = now();
      steps[name] = Math.round(at - previous);
      previous = at;
    },
    finish() {
      const durationMs = Math.round(now() - startedAt);
      if (durationMs < SLOW_TOTAL_MS) return;
      void appendDiagnosticLog({ event, level: 'info', occurred_at: new Date().toISOString(),
        payload: { durationMs, ...steps }, source: 'electron.main' }).catch(() => undefined);
    }
  };
}
