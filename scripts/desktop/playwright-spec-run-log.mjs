#!/usr/bin/env node
/* global console, process */

import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Playwright specs run locally by change scope, so nothing else shows which ones have gone
// unrun. This reporter keeps the last local result per spec; run this file to list stale ones.
export const SPEC_RUN_LOG = '.cache/playwright-spec-runs.json';
const SPEC_ROOTS = ['tests/desktop', 'tests/e2e'];
const DAY_MS = 86_400_000;

export function readSpecRuns(logPath = SPEC_RUN_LOG) {
  try {
    return JSON.parse(readFileSync(logPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

export function recordSpecRuns(outcomes, { logPath = SPEC_RUN_LOG, now = new Date() } = {}) {
  if (outcomes.size === 0) return;
  const runs = readSpecRuns(logPath);
  for (const [file, passed] of outcomes) {
    const at = now.toISOString();
    runs[file] = { lastRun: at, lastPass: passed ? at : runs[file]?.lastPass ?? null };
  }
  mkdirSync(path.dirname(logPath), { recursive: true });
  const temporary = `${logPath}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(runs, null, 2)}\n`);
  renameSync(temporary, logPath);
}

export default class SpecRunLogReporter {
  outcomes = new Map();

  constructor(options = {}) {
    this.options = options;
  }

  onTestEnd(test, result) {
    // A skipped test proves nothing about its spec, and a retry supersedes the earlier attempt.
    if (result.status === 'skipped' || (result.status !== 'passed' && result.retry < test.retries)) return;
    const file = path.relative(process.cwd(), test.location.file).replaceAll('\\', '/');
    this.outcomes.set(file, (this.outcomes.get(file) ?? true) && result.status === 'passed');
  }

  onEnd() {
    if (process.env.CI) return;
    try {
      recordSpecRuns(this.outcomes, this.options);
    } catch (error) {
      console.error(`[playwright-spec-run-log] ${error.message}`);
    }
  }
}

export function listStaleSpecs(specs, runs, { days, now = new Date() }) {
  const cutoff = now.getTime() - days * DAY_MS;
  return specs.map((file) => ({ file, lastPass: runs[file]?.lastPass ?? null, lastRun: runs[file]?.lastRun ?? null }))
    .filter(({ lastPass }) => !lastPass || Date.parse(lastPass) < cutoff)
    .sort((a, b) => (a.lastPass ?? '').localeCompare(b.lastPass ?? '') || a.file.localeCompare(b.file));
}

function main() {
  const days = Number(process.argv[2] ?? 30);
  if (!(days > 0)) throw new Error('Usage: node scripts/desktop/playwright-spec-run-log.mjs [days]');
  const specs = SPEC_ROOTS.flatMap((root) => readdirSync(root, { recursive: true })
    .filter((entry) => entry.endsWith('.spec.ts'))
    .map((entry) => `${root}/${entry.replaceAll('\\', '/')}`));
  const stale = listStaleSpecs(specs, readSpecRuns(), { days });
  for (const { file, lastPass, lastRun } of stale) {
    const state = lastPass ? `last passed ${lastPass.slice(0, 10)}` : lastRun ? 'never passed' : 'no recorded run';
    console.log(`${state}\t${file}`);
  }
  console.log(`${stale.length} of ${specs.length} specs have no recorded local pass in the last ${days} days`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
