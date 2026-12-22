#!/usr/bin/env node
/* global console, process */

import { spawnSync } from 'node:child_process';

import { collectMacosHostTestFiles } from './macos-host-test-files.mjs';

const [reportPath] = process.argv.slice(2);
if (!reportPath) {
  console.error('Usage: node scripts/run-macos-host-test-bucket.mjs <report.json>');
  process.exit(1);
}
// Elsewhere these cases are skipped and the run would pass without checking anything.
if (process.platform !== 'darwin') {
  console.error('[macos-host-test-bucket] requires macOS');
  process.exit(1);
}

const result = spawnSync(process.execPath, [
  'scripts/run-vitest-with-summary.mjs',
  reportPath,
  '--',
  '--silent=passed-only',
  '--pool=forks',
  '--maxWorkers=2',
  '--no-file-parallelism',
  '--testTimeout=30000',
  '--hookTimeout=30000',
  ...collectMacosHostTestFiles()
], { env: process.env, stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
