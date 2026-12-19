// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { expect, it } from 'vitest';

it.runIf(process.platform === 'darwin')('resets only the development identity when explicitly requested', () => {
  const parent = path.resolve('.tmp/artifacts/T1040/reset-host');
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(path.join(parent, 'run-'));
  try {
    const binary = path.join(root, 'fixture');
    execFileSync('xcrun', ['swiftc', '-D', 'DEBUG', '-parse-as-library',
      '-module-cache-path', path.resolve('.cache/ios-runtime-contract/clang'),
      'ios/App/App/FolioleAcceptanceDataReset.swift',
      'scripts/ios/fixtures/acceptance-data-reset.swift', '-o', binary]);
    expect(execFileSync(binary, [path.join(root, 'home')], { encoding: 'utf8' }))
      .toContain('acceptance-data-reset-passed');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 60_000);
