// @vitest-environment node
/* global console, process */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFailed } from 'vitest';

import { assertAgentCompletionMessage } from './codex/codex-task-completion.mjs';
import { formatGateQueueMessage, isLockStale, resourcesForClass, sharedGateRoot } from './lib/resource-gate.mjs';
import { normalizeSpawnCommand } from './lib/spawn-command.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GATE_SCRIPT = path.join(REPO_ROOT, 'scripts', 'with-resource-gate.mjs');

function runGate({ className, command, env = {}, runtimeDir }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [GATE_SCRIPT, className, '--', ...command], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        FOLIOLE_RESOURCE_GATE_HELD: '',
        FOLIOLE_RESOURCE_GATE_POLL_MS: '25',
        FOLIOLE_RESOURCE_GATE_PROGRESS_MS: '50',
        FOLIOLE_RESOURCE_GATE_RUNTIME_DIR: runtimeDir,
        ...env
      }
    });
    let stdout = '';
    let stderr = '';
    onTestFailed(() => {
      console.info(JSON.stringify({
        event: 'resource_gate_test_failure', className, command, pid: child.pid,
        exitCode: child.exitCode, signalCode: child.signalCode, stdout, stderr
      }));
    });
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      resolve({ code, stderr, stdout });
    });
  });
}

async function waitForLogLine(logFile, line) {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const text = await readFile(logFile, 'utf8').catch(() => '');
    if (text.split('\n').includes(line)) return;
    await delay(25);
  }
  throw new Error(`log line ${line} never appeared`);
}

async function withFixture(fn) {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'resource-gate-'));
  try {
    const runtimeDir = path.join(tempDir, 'runtime');
    const logFile = path.join(tempDir, 'runs.log');
    const stub = path.join(tempDir, 'stub.mjs');
    await writeFile(
      stub,
      [
        "import { appendFile } from 'node:fs/promises';",
        "import { setTimeout as delay } from 'node:timers/promises';",
        "const [label, ms = '0', code = '0'] = process.argv.slice(2);",
        "await appendFile(process.env.RESOURCE_GATE_LOG, `${label}:start\\n`);",
        'await delay(Number(ms));',
        "await appendFile(process.env.RESOURCE_GATE_LOG, `${label}:end\\n`);",
        'process.exit(Number(code));'
      ].join('\n'),
      'utf8'
    );
    return await fn({ logFile, runtimeDir, stub, tempDir });
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

describe('resource gate', () => {
  it('serializes node-heavy commands', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      const env = { RESOURCE_GATE_LOG: logFile };
      const first = runGate({ className: 'node-heavy', command: [process.execPath, stub, 'first', '100'], env, runtimeDir });
      const second = runGate({ className: 'node-heavy', command: [process.execPath, stub, 'second', '20'], env, runtimeDir });
      const results = await Promise.all([first, second]);
      const log = (await readFile(logFile, 'utf8')).trim().split('\n');

      expect(results.map((result) => result.code)).toEqual([0, 0]);
      expect(log.indexOf('first:end') < log.indexOf('second:start') || log.indexOf('second:end') < log.indexOf('first:start')).toBe(true);
    });
  });

  it('keeps a fresh initializing lock until its owner releases it', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      await mkdir(runtimeDir, { recursive: true });
      const lockFile = path.join(runtimeDir, 'resource-gate.node-heavy.lock');
      await writeFile(lockFile, '', 'utf8');
      const queued = runGate({
        className: 'node-heavy', command: [process.execPath, stub, 'queued', '1'],
        env: { RESOURCE_GATE_LOG: logFile }, runtimeDir
      });

      await delay(100);
      expect(await readFile(lockFile, 'utf8')).toBe('');
      await rm(lockFile);
      expect(await queued).toMatchObject({ code: 0 });
      expect(await readFile(logFile, 'utf8')).toContain('queued:end');
    });
  });

  it('makes preview conflict with node-heavy', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      const env = { RESOURCE_GATE_LOG: logFile };
      const preview = runGate({ className: 'preview', command: [process.execPath, stub, 'preview', '120'], env, runtimeDir });
      const nodeHeavy = runGate({ className: 'node-heavy', command: [process.execPath, stub, 'test', '10'], env, runtimeDir });
      await Promise.all([preview, nodeHeavy]);
      const log = (await readFile(logFile, 'utf8')).trim().split('\n');

      expect(log.indexOf('preview:end') < log.indexOf('test:start') || log.indexOf('test:end') < log.indexOf('preview:start')).toBe(true);
    });
  });

  it('lets the resident desktop preview run beside node-heavy work', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      const env = { RESOURCE_GATE_LOG: logFile };
      const resident = runGate({ className: 'resident-preview', command: [process.execPath, stub, 'resident', '4000'], env, runtimeDir });
      await waitForLogLine(logFile, 'resident:start');
      const nodeHeavy = runGate({ className: 'node-heavy', command: [process.execPath, stub, 'test', '10'], env, runtimeDir });
      await Promise.all([resident, nodeHeavy]);
      const log = (await readFile(logFile, 'utf8')).trim().split('\n');

      expect(log.indexOf('test:end')).toBeLessThan(log.indexOf('resident:end'));
      expect(resourcesForClass('resident-preview')).toEqual(['preview']);
    });
  });

  it('lets hidden desktop runs beside the resident preview but not beside node-heavy work', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      const env = { RESOURCE_GATE_LOG: logFile };
      const resident = runGate({ className: 'resident-preview', command: [process.execPath, stub, 'resident', '4000'], env, runtimeDir });
      await waitForLogLine(logFile, 'resident:start');
      const hidden = runGate({ className: 'hidden-desktop', command: [process.execPath, stub, 'hidden', '10'], env, runtimeDir });
      await Promise.all([resident, hidden]);
      const log = (await readFile(logFile, 'utf8')).trim().split('\n');

      expect(log.indexOf('hidden:end')).toBeLessThan(log.indexOf('resident:end'));
      expect(resourcesForClass('hidden-desktop')).toEqual(['node-heavy']);
    });
  });

  it('passes through when the resource is already held by the current chain', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      await mkdir(runtimeDir, { recursive: true });
      await writeFile(path.join(runtimeDir, 'resource-gate.node-heavy.lock'), '{"pid":99999999}\n', 'utf8');
      const result = await runGate({
        className: 'node-heavy',
        command: [process.execPath, stub, 'reentrant', '1'],
        env: { FOLIOLE_RESOURCE_GATE_HELD: 'node-heavy', RESOURCE_GATE_LOG: logFile },
        runtimeDir
      });

      expect(result.code).toBe(0);
      expect(await readFile(logFile, 'utf8')).toContain('reentrant:end');
    });
  });

  it('preserves command failure and lets the next caller proceed', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      const env = { RESOURCE_GATE_LOG: logFile };
      const failed = await runGate({ className: 'node-heavy', command: [process.execPath, stub, 'bad', '1', '6'], env, runtimeDir });
      const next = await runGate({ className: 'node-heavy', command: [process.execPath, stub, 'next', '1'], env, runtimeDir });

      expect(failed.code).toBe(6);
      expect(next.code).toBe(0);
      expect(await readFile(logFile, 'utf8')).toContain('next:end');
    });
  });

  it('terminates timed out commands and lets the next caller proceed', { meta: { calibratedMs: 20000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      const baseEnv = {
        FOLIOLE_WINDOWS_PROCESS_EXIT_TIMEOUT_MS: '1000',
        RESOURCE_GATE_LOG: logFile
      };
      const timeoutEnv = {
        ...baseEnv,
        FOLIOLE_RESOURCE_GATE_COMMAND_TIMEOUT_MS: '1000',
      };
      const timedOut = await runGate({
        className: 'node-heavy',
        command: [process.execPath, stub, 'slow', '30000'],
        env: timeoutEnv,
        runtimeDir
      });
      const next = await runGate({
        className: 'node-heavy',
        command: [process.execPath, stub, 'after-timeout', '1'],
        env: baseEnv,
        runtimeDir
      });
      const log = await readFile(logFile, 'utf8');

      expect(timedOut.code).toBe(1);
      expect(timedOut.stdout).toContain('timed out');
      expect(next, `${next.stdout}\n${next.stderr}`).toMatchObject({ code: 0 });
      expect(log).toContain('slow:start');
      expect(log).not.toContain('slow:end');
      expect(log).toContain('after-timeout:end');
    });
  });

  it('takes over stale locks and prints safe queue progress', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      await mkdir(runtimeDir, { recursive: true });
      await writeFile(
        path.join(runtimeDir, 'resource-gate.node-heavy.lock'),
        `${JSON.stringify({
          className: 'node-heavy',
          heartbeatAt: Date.now() - 10_000,
          pid: 99999999,
          schemaVersion: 1,
          startedAt: Date.now() - 10_000
        })}\n`,
        'utf8'
      );
      const result = await runGate({
        className: 'node-heavy',
        command: [process.execPath, stub, 'takeover', '1'],
        env: { FOLIOLE_RESOURCE_GATE_STALE_MS: '1', RESOURCE_GATE_LOG: logFile },
        runtimeDir
      });
      const message = formatGateQueueMessage({ className: 'node-heavy', holderPid: 1234, resource: 'node-heavy', seconds: 1 });

      expect(result.code).toBe(0);
      expect(message).not.toMatch(/preview|failed|error|STARTED|SYNCED/iu);
      expect(() => assertAgentCompletionMessage(message)).not.toThrow();
    });
  });

  it('launches npm through cmd on Windows', () => {
    expect(normalizeSpawnCommand(['npm', 'run', 'electron:compile:raw'], 'win32')).toEqual({
      args: ['/d', '/s', '/c', 'npm', 'run', 'electron:compile:raw'],
      bin: 'cmd.exe'
    });
    expect(normalizeSpawnCommand(['node', '--version'], 'win32')).toEqual({
      args: ['--version'],
      bin: 'node'
    });
    expect(normalizeSpawnCommand(['npm', 'run', 'quality:fast'], 'darwin')).toEqual({
      args: ['run', 'quality:fast'],
      bin: 'npm'
    });
    expect(normalizeSpawnCommand(['node', '--version'], 'linux')).toEqual({
      args: ['--version'],
      bin: 'node'
    });
  });

  it('shares one lock directory across all worktrees of the repository', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'foliole-gate-root-'));
    try {
      const mainRoot = path.join(tempDir, 'main');
      const worktree = path.join(mainRoot, '.claude', 'worktrees', 'wt');
      const gitDir = path.join(mainRoot, '.git', 'worktrees', 'wt');
      await mkdir(gitDir, { recursive: true });
      await mkdir(worktree, { recursive: true });
      await writeFile(path.join(worktree, '.git'), `gitdir: ${gitDir}\n`, 'utf8');
      await writeFile(path.join(gitDir, 'commondir'), '../..\n', 'utf8');

      expect(sharedGateRoot(mainRoot)).toBe(mainRoot);
      expect(sharedGateRoot(worktree)).toBe(mainRoot);
      expect(sharedGateRoot(path.join(tempDir, 'not-a-repo'))).toBe(path.join(tempDir, 'not-a-repo'));
    } finally {
      await rm(tempDir, { force: true, recursive: true });
    }
  });

  it('keeps a lock whose holder looks dead but is still heartbeating', () => {
    const lock = (ageMs) => ({ heartbeatAt: Date.now() - ageMs, pid: 99999999, schemaVersion: 1, startedAt: Date.now() - ageMs });

    expect(isLockStale(lock(1_000), 60 * 60_000, 30_000)).toBe(false);
    expect(isLockStale(lock(120_000), 60 * 60_000, 30_000)).toBe(true);
    expect(isLockStale({ ...lock(120_000), pid: process.pid }, 60 * 60_000, 30_000)).toBe(false);
    expect(isLockStale({ ...lock(2 * 60 * 60_000), pid: process.pid }, 60 * 60_000, 30_000)).toBe(true);
  });
});
