// @vitest-environment node
/* global process, URL */

import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { runNativeLinuxAndroidHost } from './native-linux-host.mjs';

describe('native Linux Android host', () => {
  it('refuses non-Linux callers before starting a host command', async () => {
    const runner = vi.fn();

    expect(await runNativeLinuxAndroidHost('gradle', ['lint'], { platform: 'win32', runner })).toBe(2);
    expect(runner).not.toHaveBeenCalled();
  });

  it('keeps hosted Gradle checks on the repository Android wrapper', async () => {
    const runner = vi.fn().mockResolvedValue(0);

    expect(await runNativeLinuxAndroidHost('gradle', ['testDebugUnitTest'], {
      env: {}, platform: 'linux', runner
    })).toBe(0);
    expect(runner).toHaveBeenCalledWith('./gradlew', ['--no-daemon', 'testDebugUnitTest'], expect.objectContaining({
      env: {}
    }));
  });

  it('rejects unregistered Gradle tasks', async () => {
    const runner = vi.fn();

    expect(await runNativeLinuxAndroidHost('gradle', ['assembleRelease'], {
      env: {}, platform: 'linux', runner
    })).toBe(2);
    expect(runner).not.toHaveBeenCalled();
  });

  it('builds and syncs companion assets without a Windows device route', async () => {
    const runner = vi.fn().mockResolvedValue(0);

    expect(await runNativeLinuxAndroidHost('sync', [], { env: {}, platform: 'linux', runner })).toBe(0);
    expect(runner.mock.calls.map(([bin, args]) => [bin, args])).toEqual([
      ['npm', ['run', 'android:schema:generate']],
      [process.execPath, [expect.stringMatching(/vite[\\/]bin[\\/]vite\.js$/u), 'build', '--config', 'vite.companion.config.ts']],
      [process.execPath, [expect.stringMatching(/@capacitor[\\/]cli[\\/]bin[\\/]capacitor$/u), 'sync', 'android']]
    ]);
  });

  it('runs the same web build steps as the package script it inlines', () => {
    const { scripts } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

    expect(scripts['android:web:build'])
      .toBe('npm run android:schema:generate && vite build --config vite.companion.config.ts');
  });

  it('stops the sync at the first failing build step', async () => {
    const runner = vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1);

    expect(await runNativeLinuxAndroidHost('sync', [], { env: {}, platform: 'linux', runner })).toBe(1);
    expect(runner).toHaveBeenCalledTimes(2);
  });
});
