import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { _electron as electron, expect, test } from '@playwright/test';

import { expectWorkspaceShell } from './harness/settings';

// The shared harness redirects every state root, which skips the paths a real user takes.
// This launch only moves HOME, so startup resolves its own locations.
function createUserEnvironment(home: string) {
  const inherited = Object.entries(process.env).filter(([key, value]) =>
    value !== undefined && !key.startsWith('FOLIOLE_') && !key.startsWith('XDG_'));
  return {
    ...Object.fromEntries(inherited) as Record<string, string>,
    HOME: home,
    XDG_CURRENT_DESKTOP: 'GNOME',
    ...(process.env.XDG_RUNTIME_DIR ? { XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR } : {})
  };
}

async function launchOnce(executablePath: string, home: string) {
  // Playwright adds --no-sandbox on Linux unless asked not to; the AppImage refuses that flag.
  const app = await electron.launch({
    chromiumSandbox: true, env: createUserEnvironment(home), executablePath
  });
  try {
    await expectWorkspaceShell(await app.firstWindow());
  } finally {
    await app.close();
  }
  return readFile(path.join(home, '.local', 'share', 'Foliole', 'device-identity', 'anchor-v1'), 'utf8');
}

test('opens the packaged Linux app for a new user and keeps its device identity', async () => {
  const executablePath = process.env.FOLIOLE_ELECTRON_INSTALLED_EXE_PATH;
  // SKIP: Requires a packaged Linux app | 2026-11-30 | revive: Run on Linux with the packaged executable configured
  test.skip(process.platform !== 'linux' || !executablePath, 'requires a Linux package');
  const home = await mkdtemp(path.join(os.tmpdir(), 'foliole-linux-first-launch-'));
  try {
    const first = await launchOnce(executablePath!, home);
    expect(await launchOnce(executablePath!, home)).toBe(first);
  } finally {
    await rm(home, { force: true, recursive: true });
  }
});
