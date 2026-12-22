#!/usr/bin/env node
/* global process */

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { assertQualityCommandAllowed } from '../quality/quality-command-contracts.mjs';

import {
  iosResourceCommand,
  iosSqliteVitestEnv,
  iosSwiftResourceArgs,
  iosVitestResourceArgs,
  resolveIosResourceMode
} from './ios-resource-profile.mjs';
import { prepareIosRuntimeContractCache } from './ios-local-storage.mjs';
import { IOS_RUNTIME_CONTRACT_TESTS, IOS_RUNTIME_SQLITE_CONTRACT_TESTS } from './ios-runtime-contract-test-files.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
assertQualityCommandAllowed('runner:ios-runtime-contract');

const resourceMode = resolveIosResourceMode();
const vitestTask = iosResourceCommand(process.execPath, [
  'scripts/run-vitest-with-summary.mjs',
  '.tmp/vitest/ios-runtime-contract.json',
  '--',
  '--hookTimeout=30000',
  '--silent=passed-only',
  '--pool=threads',
  ...iosVitestResourceArgs(resourceMode),
  ...IOS_RUNTIME_CONTRACT_TESTS
], resourceMode);
const vitest = spawnSync(vitestTask.command, vitestTask.args, { cwd: REPO_ROOT, stdio: 'inherit' });

if (vitest.error) throw vitest.error;
if (vitest.status !== 0) {
  process.exitCode = vitest.status ?? 1;
} else {
  const sqliteTask = {
    command: process.execPath,
    args: [
      'scripts/electron-sqlite-runner.mjs',
      'scripts/test-files.mjs',
      ...IOS_RUNTIME_SQLITE_CONTRACT_TESTS
    ]
  };
  const sqlite = spawnSync(sqliteTask.command, sqliteTask.args, {
    cwd: REPO_ROOT,
    env: iosSqliteVitestEnv(process.env),
    stdio: 'inherit'
  });
  if (sqlite.error) throw sqlite.error;
  if (sqlite.status !== 0) process.exit(sqlite.status ?? 1);

  const cachePaths = prepareIosRuntimeContractCache(REPO_ROOT);
  const nativeTask = iosResourceCommand('swift', [
    'test',
    ...iosSwiftResourceArgs(resourceMode),
    '--disable-sandbox',
    '--package-path', 'ios/App',
    '--scratch-path', cachePaths.scratchPath
  ], resourceMode);
  const native = spawnSync(nativeTask.command, nativeTask.args, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      CLANG_MODULE_CACHE_PATH: cachePaths.clangModuleCache,
      SWIFTPM_MODULECACHE_OVERRIDE: cachePaths.swiftpmModuleCache
    }
  });
  if (native.error) throw native.error;
  process.exitCode = native.status ?? 1;
}
