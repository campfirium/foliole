// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import SpecRunLogReporter, { listStaleSpecs, readSpecRuns, recordSpecRuns } from './playwright-spec-run-log.mjs';

let root;
let logPath;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'spec-run-log-'));
  logPath = path.join(root, 'cache/runs.json');
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const spec = (name) => ({ location: { file: path.resolve('tests/desktop', name) }, retries: 1 });

it('records each spec once from its final attempts and ignores skipped tests', () => {
  vi.stubEnv('CI', '');
  const reporter = new SpecRunLogReporter({ logPath, now: new Date('2026-01-02T00:00:00Z') });
  reporter.onTestEnd(spec('a.spec.ts'), { status: 'failed', retry: 0 });
  reporter.onTestEnd(spec('a.spec.ts'), { status: 'passed', retry: 1 });
  reporter.onTestEnd(spec('b.spec.ts'), { status: 'timedOut', retry: 1 });
  reporter.onTestEnd(spec('b.spec.ts'), { status: 'passed', retry: 0 });
  reporter.onTestEnd(spec('c.spec.ts'), { status: 'skipped', retry: 0 });
  reporter.onEnd();
  const at = '2026-01-02T00:00:00.000Z';
  expect(readSpecRuns(logPath)).toEqual({
    'tests/desktop/a.spec.ts': { lastRun: at, lastPass: at },
    'tests/desktop/b.spec.ts': { lastRun: at, lastPass: null }
  });
});

it('keeps the last pass when a later run fails, and writes nothing in CI', () => {
  recordSpecRuns(new Map([['tests/desktop/a.spec.ts', true]]), { logPath, now: new Date('2026-01-01T00:00:00Z') });
  recordSpecRuns(new Map([['tests/desktop/a.spec.ts', false]]), { logPath, now: new Date('2026-01-05T00:00:00Z') });
  const expected = { 'tests/desktop/a.spec.ts': {
    lastRun: '2026-01-05T00:00:00.000Z', lastPass: '2026-01-01T00:00:00.000Z' } };
  expect(readSpecRuns(logPath)).toEqual(expected);

  vi.stubEnv('CI', 'true');
  const reporter = new SpecRunLogReporter({ logPath });
  reporter.onTestEnd(spec('b.spec.ts'), { status: 'passed', retry: 0 });
  reporter.onEnd();
  expect(readSpecRuns(logPath)).toEqual(expected);
});

it('lists never-passed specs first, then the oldest passes beyond the window', () => {
  const runs = {
    old: { lastPass: '2026-01-01T00:00:00.000Z', lastRun: '2026-01-01T00:00:00.000Z' },
    recent: { lastPass: '2026-02-27T00:00:00.000Z', lastRun: '2026-02-27T00:00:00.000Z' }
  };
  expect(listStaleSpecs(['recent', 'old', 'unrun'], runs, { days: 30, now: new Date('2026-03-01T00:00:00Z') })
    .map(({ file }) => file)).toEqual(['unrun', 'old']);
});
