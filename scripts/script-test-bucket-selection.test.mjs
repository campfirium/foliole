// @vitest-environment node
/* global process */

import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import {
  GATE_INTEGRATION_SCRIPT_NAMES,
  changedFilesNeedScriptTests,
  collectScriptTestFiles,
  isLinuxOnlyScriptTest,
  selectGateIntegrationScriptNames,
  selectScriptTestBucketFiles
} from './script-test-bucket-selection.mjs';

function expectExactPartition(expected, parts) {
  const flattened = parts.flat();
  expect([...flattened].sort()).toEqual([...expected].sort());
  expect(new Set(flattened).size).toBe(flattened.length);
}

describe('script test bucket root matching', () => {
  it('matches changed files against the script test bucket roots', () => {
    expect(changedFilesNeedScriptTests([])).toBe(true);
    expect(changedFilesNeedScriptTests(['scripts/run-script-test-bucket.mjs'])).toBe(true);
    expect(changedFilesNeedScriptTests(['scripts/demo/export-demo-pack.mjs'])).toBe(true);
    expect(changedFilesNeedScriptTests(['scripts/quality/quality-gate-target.sh'])).toBe(true);
    expect(changedFilesNeedScriptTests(['scripts/linux/accept-linux-deb.mjs'])).toBe(true);
    expect(changedFilesNeedScriptTests(['scripts/script-test-bucket-selection.mjs'])).toBe(true);
    expect(changedFilesNeedScriptTests(['scripts/windows/windows-preview-native.mjs'])).toBe(false);
    expect(changedFilesNeedScriptTests(['src/app/App.tsx'])).toBe(false);
    expect(changedFilesNeedScriptTests(['scripts/desktop/playwright-desktop-native-hidden.mjs'])).toBe(true);
    expect(changedFilesNeedScriptTests(['scripts/macos/package-mas.mjs'])).toBe(false);
  });

  it('collects scripts/lib contract tests in the formal core bucket', () => {
    const coreFiles = selectScriptTestBucketFiles('core', collectScriptTestFiles(), 'linux');

    expect(coreFiles).toContain('scripts/lib/path-domains.test.mjs');
    expect(coreFiles).toContain('scripts/lib/script-domain-registry.test.mjs');
    expect(coreFiles).toContain('scripts/linux/accept-linux-deb.test.mjs');
  });

  it('keeps Linux-only repository proofs on Linux rather than Windows tooling', () => {
    const files = [
      'scripts/check-ui-copy-guard.test.mjs',
      'scripts/linux/package-linux-deb.test.mjs'
    ];
    expect(isLinuxOnlyScriptTest(files[1])).toBe(true);
    expect(selectScriptTestBucketFiles('core', files, 'linux')).toEqual(files);
    expect(selectScriptTestBucketFiles('core', files, 'win32')).toEqual([files[0]]);
  });

  it('partitions hosted Windows tooling without missing or duplicating tests', () => {
    const files = collectScriptTestFiles();
    const core = selectScriptTestBucketFiles('core', files);
    const gate = selectScriptTestBucketFiles('gate', files);

    expectExactPartition(core, [
      selectScriptTestBucketFiles('core-one', files),
      selectScriptTestBucketFiles('core-two', files)
    ]);
    expectExactPartition(gate, [
      selectScriptTestBucketFiles('gate-one', files),
      selectScriptTestBucketFiles('gate-two', files)
    ]);
    expectExactPartition(GATE_INTEGRATION_SCRIPT_NAMES, [
      selectGateIntegrationScriptNames('integration-one', 'linux'),
      selectGateIntegrationScriptNames('integration-two', 'linux')
    ]);
  });

  it('runs only Windows host script tests on Windows tooling', () => {
    const files = [
      'scripts/quality/pinned-npm.test.mjs',
      'scripts/release-doctor.test.mjs',
      'scripts/quality/quality-gate-route-json.test.mjs',
      'scripts/quality/quality-skip-lint.test.mjs',
      'scripts/quality/quality-gate-target.test.mjs',
      'scripts/quality/quality-gate-telemetry.test.mjs',
      'scripts/preview/preview-dedupe.test.mjs',
      'scripts/test-files.test.mjs'
    ];
    expect(selectScriptTestBucketFiles('core', files, 'win32')).toEqual([files[0]]);
    expect(selectScriptTestBucketFiles('gate', files, 'win32')).toEqual([files[2]]);
    expect(selectScriptTestBucketFiles('gate-integration', files, 'win32')).toEqual([files[4]]);
    expect(selectScriptTestBucketFiles('preview', files, 'win32')).toEqual([files[6]]);
    expect(selectScriptTestBucketFiles('node', files, 'win32')).toEqual([files[7]]);
    expect(selectScriptTestBucketFiles('core', files, 'linux')).toEqual([files[0], files[1]]);
    expect(selectScriptTestBucketFiles('all', files, 'win32')).toEqual(files);
    expect(selectGateIntegrationScriptNames('integration-one', 'win32', files)).toEqual([]);
    expect(selectGateIntegrationScriptNames('integration-two', 'win32', files))
      .toEqual(['test:quality:gate-integration:target-core']);
  });

  it('exposes changed-file matching through the CLI command', () => {
    const scriptChange = spawnSync(process.execPath, ['scripts/script-test-bucket-selection.mjs', 'changed-files-need-script-tests'], {
      input: 'scripts/quality/quality-gate-target.sh\n',
      encoding: 'utf8'
    });
    const productChange = spawnSync(process.execPath, ['scripts/script-test-bucket-selection.mjs', 'changed-files-need-script-tests'], {
      input: 'src/app/example.ts\n',
      encoding: 'utf8'
    });

    expect(scriptChange.status).toBe(0);
    expect(productChange.status).toBe(1);
  });
});
