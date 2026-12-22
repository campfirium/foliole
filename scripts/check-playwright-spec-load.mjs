#!/usr/bin/env node
/* global console, process */

// Hosted quality does not run the desktop and e2e specs. Listing them still loads every
// file, so one spec that no longer loads cannot silently empty its whole suite.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLAYWRIGHT_CONFIGS = ['playwright.desktop.config.ts', 'playwright.config.ts'];

export function listPlaywrightSpecs(config) {
  // --reporter keeps the configured reporters from writing reports or run logs.
  const result = spawnSync(process.execPath,
    ['node_modules/playwright/cli.js', 'test', '--config', config, '--list', '--reporter=list'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`;
  return { config, ok: result.status === 0, output };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  for (const { config, ok, output } of PLAYWRIGHT_CONFIGS.map(listPlaywrightSpecs)) {
    if (ok) {
      console.log(`[playwright-spec-load] ${config}: ${output.trim().split('\n').at(-1)}`);
    } else {
      console.error(`[playwright-spec-load] ${config} cannot list its specs:\n${output}`);
      process.exitCode = 1;
    }
  }
}
