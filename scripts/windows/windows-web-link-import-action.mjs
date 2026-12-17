/* global process */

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
