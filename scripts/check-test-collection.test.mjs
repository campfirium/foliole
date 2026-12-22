// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { checkRepositoryTestCollection, findCollectionProblems, isMacosOnlyTestSource } from './check-test-collection.mjs';
import { collectMacosHostTestFiles } from './macos-host-test-files.mjs';
import { collectReleaseDesktopSourceTestFiles } from './run-release-desktop-source-test-bucket.mjs';
import { collectScriptTestFiles } from './script-test-bucket-selection.mjs';
import { isDesktopSourceTestPath, isScriptTestPath, UNCOLLECTED_TESTS } from './test-collection-policy.mjs';

// Spelled apart so this file does not look macOS-only to the check it tests.
const PLATFORM = ['process', 'platform'].join('.');
const MACOS_CASE = `it.runIf(${PLATFORM} === 'darwin')('works', () => {});`;

function problems(overrides) {
  return findCollectionProblems({
    collected: new Set(['src/a.test.ts']), files: ['src/a.test.ts'], macosHost: new Set(),
    readSource: () => '', uncollected: new Map(), ...overrides
  });
}

describe('repository test collection', () => {
  it('has a hosted channel or a stated reason for every test file', () => {
    const { files, problems: found } = checkRepositoryTestCollection();
    expect(found).toEqual([]);
    expect(files.length).toBeGreaterThan(5000);
    expect([...UNCOLLECTED_TESTS.values()].every((reason) => reason.length > 20)).toBe(true);
  });

  it('takes new script and source directories without a list edit', () => {
    expect(isScriptTestPath('scripts/brand-new/tool.test.mjs')).toBe(true);
    expect(isDesktopSourceTestPath('src/brandNew/View.test.tsx')).toBe(true);
    expect(isDesktopSourceTestPath('src/newRootFile.test.ts')).toBe(true);
    expect(isScriptTestPath('scripts/macos/tool.test.mjs')).toBe(false);
    expect(isDesktopSourceTestPath('src/shared/tool.test.ts')).toBe(false);
  });

  it('collects the directories that no channel used to run', () => {
    const scripts = collectScriptTestFiles();
    for (const directory of ['build', 'desktop', 'mobile', 'security', 'sync-group']) {
      expect(scripts.some((file) => file.startsWith(`scripts/${directory}/`)), directory).toBe(true);
    }
    const sources = collectReleaseDesktopSourceTestFiles();
    expect(sources).toContain('src/startupWatchdog.test.ts');
    expect(sources.some((file) => file.startsWith('src/demo/'))).toBe(true);
    expect(collectMacosHostTestFiles().some((file) => file.startsWith('scripts/macos/'))).toBe(true);
  });
});

describe('collection problems', () => {
  it('accepts collected files and files with a stated reason', () => {
    expect(problems({ files: ['src/a.test.ts', 'src/b.test.ts'], uncollected: new Map([['src/b.test.ts', 'why']]) }))
      .toEqual([]);
  });

  it('reports a file that no channel collects', () => {
    expect(problems({ files: ['src/a.test.ts', 'src/b.test.ts'] })).toEqual([
      'not collected by any hosted channel: src/b.test.ts'
    ]);
  });

  it('reports macOS-only cases that only skip on the other hosts', () => {
    expect(problems({ readSource: () => MACOS_CASE })).toEqual([
      'macOS-only cases never run; add it to macos-host-test-files.mjs: src/a.test.ts'
    ]);
    expect(problems({ macosHost: new Set(['src/a.test.ts']), readSource: () => MACOS_CASE })).toEqual([]);
  });

  it('reports list entries whose file is gone or is collected again', () => {
    expect(problems({ macosHost: new Set(['src/gone.test.ts']), uncollected: new Map([['src/a.test.ts', 'why']]) }))
      .toEqual([
        'listed for the macOS job but does not exist: src/gone.test.ts',
        'stale entry in UNCOLLECTED_TESTS: src/a.test.ts'
      ]);
  });

  it('recognizes the macOS gates and ignores other platform branches', () => {
    expect(isMacosOnlyTestSource(`it.skipIf(${PLATFORM} !== 'darwin').each([1])('x', run)`)).toBe(true);
    expect(isMacosOnlyTestSource(`if (${PLATFORM} !== 'darwin') return;`)).toBe(true);
    expect(isMacosOnlyTestSource(`const java = ${PLATFORM} === 'darwin' ? brew : system;`)).toBe(false);
  });
});
