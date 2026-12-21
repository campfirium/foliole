/* global process */

// Lock-state helpers and the wording of queue and status output. Queue lines reach agent completion checks,
// so they avoid words such as preview, failed or error.

const LOG_PREFIX = '[validation-resource-gate]';
export const DEFAULT_HEARTBEAT_MS = 30_000;

export function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function isPidAlive(pid) {
  try {
    return Number.isInteger(pid) && pid > 0 && process.kill(pid, 0);
  } catch {
    return false;
  }
}

// A sandboxed caller cannot see processes it did not start, so a live holder can look dead.
// A missing pid only counts once the holder has also missed its heartbeats.
export function isLockStale(lock, staleMs, heartbeatMs = DEFAULT_HEARTBEAT_MS) {
  if (!lock || lock.schemaVersion !== 1) {
    return true;
  }
  const lastSeenAt = Number(lock.heartbeatAt ?? lock.startedAt ?? 0);
  if (!Number.isFinite(lastSeenAt)) return true;
  const ageMs = Date.now() - lastSeenAt;
  if (ageMs > staleMs) return true;
  return ageMs > Math.min(staleMs, heartbeatMs * 3) && !isPidAlive(Number(lock.pid));
}

export function formatGateQueueMessage({ className, command, holderPid, resource, seconds }) {
  const holderCommand = command ? ` holder_command=${JSON.stringify(String(command).slice(0, 120))}` : '';
  return `${LOG_PREFIX} queue held_by_class=${className} resource=${resource} holder_pid=${holderPid} elapsed=${seconds}s eta=unknown${holderCommand}`;
}

export function formatResidentBlockNote(className) {
  return `${LOG_PREFIX} class ${className} waits for the resident DEV session and holds nothing meanwhile; `
    + 'unit tests use node-heavy, desktop specs use hidden mode; stop DEV with npm run macos:dev:stop if this run must not wait';
}

export function formatStatusLine(resource, lock, now = Date.now()) {
  if (!lock) return `${resource.padEnd(11)} free`;
  const seconds = (at) => `${Math.max(0, Math.round((now - Number(at ?? now)) / 1000))}s`;
  const alive = isPidAlive(Number(lock.pid)) ? 'alive' : 'not-visible';
  return `${resource.padEnd(11)} ${String(lock.className ?? 'unknown').padEnd(17)} pid=${lock.pid} ${alive} `
    + `held=${seconds(lock.startedAt)} heartbeat=${seconds(lock.heartbeatAt ?? lock.startedAt)} command=${JSON.stringify(lock.command ?? '')}`;
}
