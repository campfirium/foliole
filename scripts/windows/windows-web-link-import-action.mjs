/* global process */

import os from 'node:os';

import { ensureWindowsPreflightDependencies } from './windows-remote-preflight-dependencies.mjs';

const ACTION = 'web-link-import';
const ACCEPTANCE_SPECS = ['tests/desktop/web-link-clipboard-import.spec.ts'];
const TIMEOUT_MS = 10 * 60_000;

export async function runWindowsWebLinkImportAcceptance(action, execute, paths) {
  if (action !== ACTION) return null;
  const result = await execute(paths.systemNode, [
    paths.systemNpmCli, 'run', 'test:e2e:desktop:native:hidden', '--', ...ACCEPTANCE_SPECS
  ], {
    cwd: paths.repoRoot,
    env: { ...process.env, FOLIOLE_DESKTOP_NATIVE_SKIP_BUILD: '1' },
    timeoutCode: 'desktop_web_link_import_timeout',
    timeoutMs: TIMEOUT_MS,
    windowsHide: true
  });
  if (result.code !== 0) {
    const detail = result.lines?.at(-1) || result.stderr || 'Web link import acceptance failed';
    throw Object.assign(new Error(String(detail).trim()), {
      exitCode: 74, result, stage: 'desktop-web-link-import'
    });
  }
  return {
    output: result.output,
    webLinkImport: { resultStatus: 'passed', specs: ACCEPTANCE_SPECS }
  };
}

// The Mac controller ships the locked npm tarballs, Electron archive and headers first (as for internal-install);
// this installs them offline, and does nothing while the lock and node_modules are unchanged.
export async function prepareWindowsWebLinkImportDependencies(action, { execute, fsApi, paths, ensure = ensureWindowsPreflightDependencies }) {
  if (action !== ACTION) return '';
  try {
    return (await ensure({ ciArgs: ['--no-save', '--no-audit', '--no-fund'], ciCommand: 'install', execute, fsApi, home: os.homedir(), paths })).output ?? '';
  } catch (error) {
    throw Object.assign(new Error(error.message), {
      exitCode: 74, output: error.output, stage: error.stage ?? 'web-link-import-dependencies'
    });
  }
}
