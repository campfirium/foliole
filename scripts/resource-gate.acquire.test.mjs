// @vitest-environment node
/* global process */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { assertAgentCompletionMessage } from './codex/codex-task-completion.mjs';
import { correctGateClass } from './lib/resource-gate-class-correction.mjs';
import { formatResidentBlockNote } from './lib/resource-gate-status.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GATE_SCRIPT = path.join(REPO_ROOT, 'scripts', 'with-resource-gate.mjs');
const GATE_LIB = path.join(REPO_ROOT, 'scripts', 'lib', 'resource-gate.mjs');

function gateEnv(runtimeDir, logFile, extra = {}) {
  return {
    ...process.env,
    FOLIOLE_RESOURCE_GATE_HELD: '',
    FOLIOLE_RESOURCE_GATE_POLL_MS: '25',
    FOLIOLE_RESOURCE_GATE_PROGRESS_MS: '50',
    FOLIOLE_RESOURCE_GATE_RUNTIME_DIR: runtimeDir,
    RESOURCE_GATE_LOG: logFile,
    ...extra
  };
}

function start(args, env) {
  const child = spawn(process.execPath, args, { cwd: REPO_ROOT, env });
  const run = { child, stderr: '', stdout: '' };
  child.stdout.on('data', (chunk) => { run.stdout += chunk.toString(); });
  child.stderr.on('data', (chunk) => { run.stderr += chunk.toString(); });
  run.done = new Promise((resolve) => child.on('close', (code) => resolve(code)));
  return run;
}

function gate(className, command, env) {
  return start([GATE_SCRIPT, className, '--', ...command], env);
}

async function waitFor(check, label) {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (await check()) return;
    await delay(25);
  }
  throw new Error(`${label} never happened`);
}

const logHas = (logFile, line) => async () => (await readFile(logFile, 'utf8').catch(() => '')).split('\n').includes(line);
const lockFiles = async (runtimeDir) => (await readdir(runtimeDir).catch(() => [])).filter((name) => name.endsWith('.lock'));

async function withFixture(fn) {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'resource-gate-acquire-'));
  try {
    const runtimeDir = path.join(tempDir, 'runtime');
    const logFile = path.join(tempDir, 'runs.log');
    const stub = path.join(tempDir, 'stub.mjs');
    await writeFile(stub, [
      "import { appendFile } from 'node:fs/promises';",
      "import { setTimeout as delay } from 'node:timers/promises';",
      "const [label, ms = '0'] = process.argv.slice(2);",
      "await appendFile(process.env.RESOURCE_GATE_LOG, `${label}:start held=${process.env.FOLIOLE_RESOURCE_GATE_HELD ?? ''}\\n`);",
      'await delay(Number(ms));',
      "await appendFile(process.env.RESOURCE_GATE_LOG, `${label}:end\\n`);"
    ].join('\n'), 'utf8');
    return await fn({ logFile, runtimeDir, stub, tempDir });
  } finally {
    await rm(tempDir, { force: true, recursive: true });
  }
}

async function startResident({ logFile, runtimeDir, stub }) {
  const resident = gate('resident-preview', [process.execPath, stub, 'resident', '60000'], gateEnv(runtimeDir, logFile));
  await waitFor(async () => (await readFile(logFile, 'utf8').catch(() => '')).includes('resident:start'), 'resident start');
  return resident;
}

describe('resource gate acquisition', () => {
  for (const className of ['preview', 'exclusive']) {
    it(`keeps node-heavy free while ${className} waits behind the resident preview`, { meta: { calibratedMs: 15000 } }, async () => {
      await withFixture(async (fixture) => {
        const { logFile, runtimeDir, stub } = fixture;
        const resident = await startResident(fixture);
        const waiter = gate(className, [process.execPath, stub, 'waiter', '1'], gateEnv(runtimeDir, logFile));
        await waitFor(async () => waiter.stdout.includes('queue'), 'waiter queue line');

        const test = gate('node-heavy', [process.execPath, stub, 'test', '1'], gateEnv(runtimeDir, logFile));
        expect(await test.done).toBe(0);
        expect(resident.child.exitCode).toBeNull();
        expect(waiter.stdout).toContain('resident DEV session');

        resident.child.kill('SIGTERM');
        expect(await waiter.done).toBe(0);
        await resident.done;
        expect(await lockFiles(runtimeDir)).toEqual([]);
      });
    });
  }

  it('fails a nested upgrade at once instead of waiting while holding the narrower lock', { meta: { calibratedMs: 15000 } }, async () => {
    await withFixture(async (fixture) => {
      const { logFile, runtimeDir, stub } = fixture;
      const resident = await startResident(fixture);
      const nested = gate('preview', [process.execPath, stub, 'nested', '1'], gateEnv(runtimeDir, logFile, { FOLIOLE_RESOURCE_GATE_HELD: 'node-heavy' }));
      const code = await Promise.race([nested.done, delay(5000).then(() => 'still waiting')]);
      resident.child.kill('SIGTERM');
      await resident.done;
      nested.child.kill('SIGTERM');

      expect(code).toBe(1);
      expect(nested.stderr).toContain('cannot widen');
    });
  });

  it('takes a free wider resource for a nested caller', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, stub }) => {
      const nested = gate('preview', [process.execPath, stub, 'nested', '1'], gateEnv(runtimeDir, logFile, { FOLIOLE_RESOURCE_GATE_HELD: 'node-heavy' }));

      expect(await nested.done).toBe(0);
      expect(await readFile(logFile, 'utf8')).toContain('held=node-heavy,preview');
      expect(await lockFiles(runtimeDir)).toEqual([]);
    });
  });

  it('leaves no lock behind when a waiting caller is terminated', { meta: { calibratedMs: 15000 } }, async () => {
    await withFixture(async (fixture) => {
      const { logFile, runtimeDir, stub } = fixture;
      const resident = await startResident(fixture);
      const waiter = gate('exclusive', [process.execPath, stub, 'waiter', '1'], gateEnv(runtimeDir, logFile));
      await waitFor(async () => waiter.stdout.includes('queue'), 'waiter queue line');
      waiter.child.kill('SIGTERM');
      await waiter.done;

      expect(await lockFiles(runtimeDir)).toEqual(['resource-gate.preview.lock']);
      resident.child.kill('SIGTERM');
      await resident.done;
    });
  });

  it('releases its locks when the signal handler itself fails', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async ({ logFile, runtimeDir, tempDir }) => {
      const holder = path.join(tempDir, 'holder.mjs');
      await writeFile(holder, [
        `import { withResourceGate } from ${JSON.stringify(GATE_LIB)};`,
        "import { appendFile } from 'node:fs/promises';",
        "await withResourceGate({ className: 'node-heavy', repoRoot: process.cwd(),",
        "  fn: async () => { await appendFile(process.env.RESOURCE_GATE_LOG, 'held\\n'); await new Promise(() => setInterval(() => {}, 1000)); },",
        "  onSignal: async () => { throw new Error('stop failed'); } });"
      ].join('\n'), 'utf8');
      const run = start([holder], gateEnv(runtimeDir, logFile));
      await waitFor(logHas(logFile, 'held'), 'holder start');
      run.child.kill('SIGTERM');
      await run.done;

      expect(await lockFiles(runtimeDir)).toEqual([]);
    });
  });

  it('runs a self-gated script given the preview class without an outer lock', { meta: { calibratedMs: 15000 } }, async () => {
    await withFixture(async (fixture) => {
      const { logFile, runtimeDir, stub, tempDir } = fixture;
      const selfGated = path.join(tempDir, 'scripts', 'quality', 'task-related-tests.mjs');
      await mkdir(path.dirname(selfGated), { recursive: true });
      await writeFile(selfGated, await readFile(stub, 'utf8'), 'utf8');
      const resident = await startResident(fixture);
      const run = gate('preview', [process.execPath, selfGated, 'related', '1'], gateEnv(runtimeDir, logFile));
      const code = await Promise.race([run.done, delay(5000).then(() => 'still waiting')]);
      resident.child.kill('SIGTERM');
      await resident.done;
      run.child.kill('SIGTERM');

      expect(code).toBe(0);
      expect(run.stdout).toContain('class corrected');
      expect(await readFile(logFile, 'utf8')).toContain('related:start held=\n');
    });
  });

  it('prints holders with --status', { meta: { calibratedMs: 10000 } }, async () => {
    await withFixture(async (fixture) => {
      const { logFile, runtimeDir } = fixture;
      const resident = await startResident(fixture);
      const status = start([GATE_SCRIPT, '--status'], gateEnv(runtimeDir, logFile));
      expect(await status.done).toBe(0);
      resident.child.kill('SIGTERM');
      await resident.done;

      expect(status.stdout).toMatch(/preview\s+resident-preview\s+pid=\d+ alive/u);
      expect(status.stdout).toMatch(/node-heavy\s+free/u);
    });
  });
});

describe('resource gate class correction', () => {
  const node = process.execPath;

  it('lowers unit test commands given the preview class to node-heavy', () => {
    for (const command of [
      ['npm', 'run', 'test:files', '--', 'a.test.ts'],
      ['npm', 'run', '-s', 'test:files', '--', 'a.test.ts'],
      ['env', 'FOO=1', 'npm', 'run', 'test:sqlite:electron', '--', 'a.test.ts'],
      [node, 'scripts/test-files.mjs', 'a.test.ts'],
      ['npx', 'vitest', 'run', 'a.test.ts'],
      [node, 'node_modules/vitest/vitest.mjs', 'run']
    ]) {
      expect(correctGateClass('preview', command), command.join(' ')).toMatchObject({ className: 'node-heavy', passthrough: false });
    }
  });

  it('drops the outer lock for scripts that take the gate themselves', () => {
    for (const command of [
      [node, 'scripts/quality/task-related-tests.mjs', 'abc123'],
      ['node', '/repo/scripts/desktop/playwright-desktop-native-hidden.mjs', 'x.spec.ts'],
      ['npm', 'run', 'test:e2e:desktop:native:hidden', '--', 'x.spec.ts'],
      ['npm', 'run', 'test:e2e:desktop:rc-golden-journey']
    ]) {
      expect(correctGateClass('preview', command), command.join(' ')).toMatchObject({ passthrough: true });
    }
  });

  it('leaves other classes and unknown commands alone', () => {
    expect(correctGateClass('exclusive', ['npm', 'run', 'test:files', '--', 'a.test.ts'])).toMatchObject({ className: 'exclusive', passthrough: false, note: null });
    expect(correctGateClass('preview', [node, 'scripts/desktop/playwright-desktop-native-visible.mjs'])).toMatchObject({ className: 'preview', passthrough: false, note: null });
    expect(correctGateClass('preview', ['npm', 'run', 'test:e2e:desktop:native:visible'])).toMatchObject({ className: 'preview', note: null });
    expect(correctGateClass('node-heavy', ['npm', 'run', 'test:files'])).toMatchObject({ className: 'node-heavy', note: null });
  });

  it('keeps the resident block note safe for completion messages', () => {
    const note = formatResidentBlockNote('exclusive');
    expect(note).not.toMatch(/preview|failed|error|STARTED|SYNCED/iu);
    expect(() => assertAgentCompletionMessage(note)).not.toThrow();
  });
});
