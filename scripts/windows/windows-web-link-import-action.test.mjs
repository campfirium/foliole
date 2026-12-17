// @vitest-environment node

import { expect, it, vi } from 'vitest';

import { WINDOWS_DEV_ACTIONS } from './windows-dev-actions.mjs';
import { WINDOWS_DEV_BUILD_ACTIONS } from './windows-dev-build-actions.mjs';
import { requiresWindowsDevDesktopBuild, windowsDevRequiredTools } from './windows-dev-build-preflight.mjs';
import { parseWindowsDevActionArgs } from './windows-dev-action-args.mjs';
import {
  prepareWindowsWebLinkImportDependencies, runWindowsWebLinkImportAcceptance
} from './windows-web-link-import-action.mjs';

const paths = { repoRoot: 'D:\\C\\foliole', systemNode: 'node.exe', systemNpmCli: 'npm-cli.js' };

it('registers and runs the fixed Windows web link import acceptance', async () => {
  expect(parseWindowsDevActionArgs(['web-link-import'], {})).toMatchObject({ action: 'web-link-import' });
  expect(WINDOWS_DEV_ACTIONS).toContain('web-link-import');
  expect(WINDOWS_DEV_BUILD_ACTIONS).toContain('web-link-import');
  expect(requiresWindowsDevDesktopBuild('web-link-import')).toBe(true);
  expect(windowsDevRequiredTools('web-link-import', { ...paths, adbPath: 'adb.exe' })).not.toContain('adb.exe');
  const execute = vi.fn(async () => ({ code: 0, output: 'passed' }));

  await expect(runWindowsWebLinkImportAcceptance('web-link-import', execute, paths))
    .resolves.toMatchObject({ webLinkImport: { resultStatus: 'passed' } });
  expect(execute).toHaveBeenCalledWith(paths.systemNode, [
    paths.systemNpmCli, 'run', 'test:e2e:desktop:native:hidden', '--',
    'tests/desktop/web-link-clipboard-import.spec.ts'
  ], expect.objectContaining({ cwd: paths.repoRoot }));
});

it('reports a failed run with the last output line', async () => {
  const execute = vi.fn(async () => ({ code: 1, lines: ['boom'], output: 'x' }));
  await expect(runWindowsWebLinkImportAcceptance('web-link-import', execute, paths))
    .rejects.toMatchObject({ exitCode: 74, message: 'boom' });
  await expect(runWindowsWebLinkImportAcceptance('other', execute, paths)).resolves.toBeNull();
});

it('installs locked dependencies offline only for this action and keeps the failing stage', async () => {
  const ensure = vi.fn(async () => ({ output: 'installed' }));
  const args = { execute: vi.fn(), fsApi: {}, paths, ensure };
  await expect(prepareWindowsWebLinkImportDependencies('web-link-import', args)).resolves.toBe('installed');
  expect(ensure).toHaveBeenCalledWith(expect.objectContaining({ ciArgs: ['--legacy-peer-deps'], paths }));
  await expect(prepareWindowsWebLinkImportDependencies('build', args)).resolves.toBe('');
  expect(ensure).toHaveBeenCalledTimes(1);
  ensure.mockRejectedValueOnce(Object.assign(new Error('no cache'), { stage: 'dependencies' }));
  await expect(prepareWindowsWebLinkImportDependencies('web-link-import', args))
    .rejects.toMatchObject({ exitCode: 74, stage: 'dependencies' });
});
