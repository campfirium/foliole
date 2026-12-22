#!/usr/bin/env node
/* global console, process */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { IOS_RUNTIME_CONTRACT_TESTS, IOS_RUNTIME_SQLITE_CONTRACT_TESTS } from './ios/ios-runtime-contract-test-files.mjs';
import { collectMacosHostTestFiles } from './macos-host-test-files.mjs';
import { buildDesktopElectronBuckets } from './run-desktop-electron-test-bucket.mjs';
import { collectReleaseDesktopSourceTestFiles } from './run-release-desktop-source-test-bucket.mjs';
import { collectScriptTestFiles } from './script-test-bucket-selection.mjs';
import { SHARED_TEST_BUCKETS } from './shared-test-bucket-config.mjs';
import { isTestFilePath, normalizeTestPath, UNCOLLECTED_TESTS } from './test-collection-policy.mjs';

const MACOS_ONLY_GATES = [
  /(?:runIf|skipIf)\(\s*process\.platform\s*[!=]==\s*'darwin'/u,
  /if \(process\.platform !== 'darwin'\) return\b/u
];

function expandTarget(target) {
  if (!statSync(target).isDirectory()) return [target];
  return readdirSync(target, { recursive: true })
    .map((entry) => path.posix.join(target, normalizeTestPath(entry)))
    .filter(isTestFilePath);
}

function androidTargets() {
  const command = JSON.parse(readFileSync('package.json', 'utf8')).scripts['test:release:android'];
  return command.split(' -- ')[1].split(' ').filter((argument) => !argument.startsWith('--'));
}

export function collectHostedTestFiles() {
  const macosHost = new Set([
    ...collectMacosHostTestFiles(), ...IOS_RUNTIME_CONTRACT_TESTS, ...IOS_RUNTIME_SQLITE_CONTRACT_TESTS
  ]);
  const collected = new Set([
    ...macosHost,
    ...collectScriptTestFiles(),
    ...collectReleaseDesktopSourceTestFiles(),
    ...buildDesktopElectronBuckets().flatMap(({ targets }) => targets),
    ...SHARED_TEST_BUCKETS.flatMap(({ targets }) => targets).flatMap(expandTarget),
    ...[...androidTargets(), 'scripts/windows'].flatMap(expandTarget)
  ]);
  return { collected, macosHost };
}

export function discoverTestFiles() {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8', maxBuffer: 64 * 1024 * 1024
  }).split('\n').filter((file) => isTestFilePath(file) && existsSync(file)).sort();
}

export function isMacosOnlyTestSource(source) {
  return MACOS_ONLY_GATES.some((pattern) => pattern.test(source));
}

export function findCollectionProblems({ files, collected, macosHost, uncollected, readSource }) {
  const known = new Set(files);
  return [
    ...files.filter((file) => !collected.has(file) && !uncollected.has(file))
      .map((file) => `not collected by any hosted channel: ${file}`),
    ...files.filter((file) => !macosHost.has(file) && !uncollected.has(file) && isMacosOnlyTestSource(readSource(file)))
      .map((file) => `macOS-only cases never run; add it to macos-host-test-files.mjs: ${file}`),
    ...[...macosHost].filter((file) => !known.has(file))
      .map((file) => `listed for the macOS job but does not exist: ${file}`),
    ...[...uncollected.keys()].filter((file) => !known.has(file) || collected.has(file))
      .map((file) => `stale entry in UNCOLLECTED_TESTS: ${file}`)
  ];
}

export function checkRepositoryTestCollection() {
  const files = discoverTestFiles();
  const problems = findCollectionProblems({
    ...collectHostedTestFiles(), files,
    uncollected: UNCOLLECTED_TESTS,
    readSource: (file) => readFileSync(file, 'utf8')
  });
  return { files, problems };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { files, problems } = checkRepositoryTestCollection();
  if (problems.length > 0) {
    console.error(['[test-collection] every test file needs a hosted channel or a reason:',
      ...problems.map((problem) => `  ${problem}`)].join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`[test-collection] ${files.length} test files checked, ${UNCOLLECTED_TESTS.size} listed as not collected`);
  }
}
