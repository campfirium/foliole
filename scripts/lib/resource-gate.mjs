/* global process */

import { readFileSync, statSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import {
  DEFAULT_HEARTBEAT_MS,
  formatGateQueueMessage,
  formatResidentBlockNote,
  formatStatusLine,
  isLockStale,
  parsePositiveInt
} from './resource-gate-status.mjs';

export { formatGateQueueMessage, isLockStale, isPidAlive } from './resource-gate-status.mjs';

const DEFAULT_POLL_MS = 1_000;
const DEFAULT_PROGRESS_MS = 30_000;
const DEFAULT_STALE_MS = 60 * 60_000;
const HELD_ENV = 'FOLIOLE_RESOURCE_GATE_HELD';
const RESOURCE_ORDER = ['node-heavy', 'preview', 'exclusive'];
const RESOURCE_CLASSES = {
  exclusive: ['node-heavy', 'preview', 'exclusive'],
  'node-heavy': ['node-heavy'],
  preview: ['node-heavy', 'preview'],
  // A resident desktop debug session stays open for hours; it excludes other previews, not checks and tests.
  'resident-preview': ['preview'],
  // Hidden desktop Playwright runs isolated data, user data and instance locks offscreen, so it can run beside the resident preview.
  'hidden-desktop': ['node-heavy']
};

export function resourcesForClass(className) {
  const resources = RESOURCE_CLASSES[className];
  if (!resources) {
    throw new Error(`unknown resource gate class: ${className}`);
  }
  return resources.toSorted((left, right) => RESOURCE_ORDER.indexOf(left) - RESOURCE_ORDER.indexOf(right));
}

function heldResources(env = process.env) {
  return new Set((env[HELD_ENV] ?? '').split(',').map((item) => item.trim()).filter(Boolean));
}

// Every git worktree of this repository must share one set of locks; otherwise sessions in
// different worktrees each hold their own "exclusive" lock and run heavy work at the same time.
export function sharedGateRoot(repoRoot) {
  const dotGit = path.join(repoRoot, '.git');
  try {
    if (statSync(dotGit).isDirectory()) return repoRoot;
    const pointer = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf8'))?.[1]?.trim();
    if (!pointer) return repoRoot;
    const gitDir = path.resolve(repoRoot, pointer);
    const commonDir = path.resolve(gitDir, readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim());
    return path.basename(commonDir) === '.git' ? path.dirname(commonDir) : repoRoot;
  } catch {
    return repoRoot;
  }
}

function runtimeDir(repoRoot, env = process.env) {
  const override = env.FOLIOLE_RESOURCE_GATE_RUNTIME_DIR ?? env.DESKTOP_VALIDATION_SERIAL_RUNTIME_DIR;
  return override ? path.resolve(repoRoot, override) : path.join(sharedGateRoot(repoRoot), '.lab/internal/runtime');
}

function lockPath(repoRoot, resource) {
  return path.join(runtimeDir(repoRoot), `resource-gate.${resource}.lock`);
}

async function readLock(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return null;
  }
}

// Write beside the lock and rename over it, so a holder killed mid-write never leaves a truncated lock.
async function writeLock(filePath, lock) {
  const temporary = `${filePath}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(lock)}\n`, 'utf8');
  await rename(temporary, filePath);
}

async function tryAcquireLock({ className, commandLabel, filePath, resource }) {
  let handle = null;
  try {
    await mkdir(path.dirname(filePath), { recursive: true });
    handle = await open(filePath, 'wx');
    const now = Date.now();
    await handle.writeFile(`${JSON.stringify({
      className, command: commandLabel, heartbeatAt: now, pid: process.pid, resource, schemaVersion: 1, startedAt: now
    })}\n`);
    return true;
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    return false;
  } finally {
    await handle?.close();
  }
}

// Returns true when the lock file is gone or was stale and has been removed.
async function clearIfFree(filePath, staleMs) {
  const lock = await readLock(filePath);
  try {
    if (!lock) {
      if (Date.now() - (await stat(filePath)).mtimeMs <= staleMs) return false;
    } else if (!isLockStale(lock, staleMs, parsePositiveInt(process.env.FOLIOLE_RESOURCE_GATE_HEARTBEAT_MS, DEFAULT_HEARTBEAT_MS))) {
      return false;
    }
    await rm(filePath, { force: true });
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return true;
    throw error;
  }
}

async function findBlocker(targets, staleMs) {
  for (const target of targets) {
    if (!(await clearIfFree(target.filePath, staleMs))) return target;
  }
  return null;
}

async function releaseOne(lock) {
  const current = await readLock(lock.filePath);
  if (Number(current?.pid) === process.pid) {
    await rm(lock.filePath, { force: true });
  }
}

async function releaseAll(locks) {
  for (const lock of locks.splice(0).toReversed()) {
    await releaseOne(lock);
  }
}

// All or nothing: a caller takes its locks only once every one is free and never waits while holding one,
// so a run queued behind the resident desktop session cannot block node-heavy work.
async function acquireAll({ className, commandLabel, held, nested, targets }) {
  const pollMs = parsePositiveInt(process.env.FOLIOLE_RESOURCE_GATE_POLL_MS, DEFAULT_POLL_MS);
  const progressMs = parsePositiveInt(process.env.FOLIOLE_RESOURCE_GATE_PROGRESS_MS, DEFAULT_PROGRESS_MS);
  const staleMs = parsePositiveInt(process.env.FOLIOLE_RESOURCE_GATE_STALE_MS, DEFAULT_STALE_MS);
  const progress = { lastAt: 0, residentNoted: false };
  for (;;) {
    const blocker = await findBlocker(targets, staleMs);
    if (!blocker) {
      for (const target of targets) {
        if (!(await tryAcquireLock({ className, commandLabel, ...target }))) break;
        held.push(target);
      }
      if (held.length === targets.length) return;
      await releaseAll(held);
    } else if (nested) {
      throw new Error(`class ${className} cannot widen the locks already held by this command chain while ${blocker.resource} is taken; run it outside the gated command`);
    } else {
      await printQueueProgress({ blocker, className, progress, progressMs });
    }
    await delay(pollMs);
  }
}

async function printQueueProgress({ blocker, className, progress, progressMs }) {
  const now = Date.now();
  if (now - progress.lastAt < progressMs) return;
  progress.lastAt = now;
  const lock = await readLock(blocker.filePath);
  if (!lock?.pid) return;
  const seconds = Math.max(0, Math.round((now - Number(lock.startedAt ?? now)) / 1000));
  process.stdout.write(`${formatGateQueueMessage({
    className: lock.className ?? 'unknown', command: lock.command, holderPid: lock.pid, resource: blocker.resource, seconds
  })}\n`);
  if (lock.className === 'resident-preview' && !progress.residentNoted) {
    progress.residentNoted = true;
    process.stdout.write(`${formatResidentBlockNote(className)}\n`);
  }
}

function startHeartbeat(locks) {
  const heartbeatMs = parsePositiveInt(process.env.FOLIOLE_RESOURCE_GATE_HEARTBEAT_MS, DEFAULT_HEARTBEAT_MS);
  const timer = globalThis.setInterval(() => {
    for (const lock of locks) {
      readLock(lock.filePath)
        .then((current) => (Number(current?.pid) === process.pid
          ? writeLock(lock.filePath, { ...current, heartbeatAt: Date.now() })
          : undefined))
        .catch(() => undefined);
    }
  }, heartbeatMs);
  timer.unref?.();
  return () => globalThis.clearInterval(timer);
}

export async function gateStatusLines(repoRoot) {
  const lines = [];
  for (const resource of RESOURCE_ORDER) {
    lines.push(formatStatusLine(resource, await readLock(lockPath(repoRoot, resource))));
  }
  return lines;
}

export async function withResourceGate({ className, commandLabel = className, fn, onSignal, repoRoot }) {
  const resources = resourcesForClass(className);
  const alreadyHeld = heldResources();
  if (resources.every((resource) => alreadyHeld.has(resource))) {
    return fn(process.env);
  }

  const targets = resources.filter((resource) => !alreadyHeld.has(resource))
    .map((resource) => ({ filePath: lockPath(repoRoot, resource), resource }));
  const held = [];
  let stopHeartbeat = () => undefined;
  const stopSignalCleanup = installSignalCleanup({ held, onSignal, stopHeartbeat: () => stopHeartbeat() });
  try {
    await acquireAll({ className, commandLabel, held, nested: alreadyHeld.size > 0, targets });
    stopHeartbeat = startHeartbeat(held);
    const childEnv = { ...process.env, [HELD_ENV]: [...new Set([...alreadyHeld, ...resources])].join(',') };
    return await fn(childEnv);
  } finally {
    stopSignalCleanup();
    stopHeartbeat();
    await releaseAll(held);
  }
}

function installSignalCleanup({ held, onSignal, stopHeartbeat }) {
  let exiting = false;
  const cleanupThenExit = async (code, signal) => {
    if (exiting) return;
    exiting = true;
    stopHeartbeat();
    try {
      await onSignal?.(signal);
    } catch {
      // The locks still go back below even when stopping the command fails.
    } finally {
      await releaseAll(held).catch(() => undefined);
      process.exit(code);
    }
  };
  const onSigint = () => cleanupThenExit(130, 'SIGINT');
  const onSigterm = () => cleanupThenExit(143, 'SIGTERM');
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);
  return () => {
    process.off('SIGINT', onSigint);
    process.off('SIGTERM', onSigterm);
  };
}
