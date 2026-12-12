// @vitest-environment node

import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { expect, it } from 'vitest';

import { copyCliScripts } from '../macos/prepare-foliole-cli.mjs';

it('runs the Windows packaged CLI through Foliole Electron without a system Node dependency', async () => {
  const source = await readFile(path.resolve('build', 'cli', 'foliole.cmd'), 'utf8');

  expect(source).toContain('set "ELECTRON_RUN_AS_NODE=1"');
  expect(source).toContain('set "FOLIOLE_PRODUCT_METADATA_PATH=%~dp0..\\resources\\app.asar\\package.json"');
  expect(source).toContain('"%~dp0..\\Foliole.exe" "%~dp0..\\resources\\scripts\\agent-control\\foliole-agent.mjs" %*');
  expect(source).toContain('exit /b %ERRORLEVEL%');
  expect(source).not.toMatch(/\bnode(?:\.exe)?\b/iu);
  expect(source).not.toContain('build/cli/foliole');
});

it('loads the embedded macOS CLI with its own metadata and launcher-provided session', async () => {
  const root = path.resolve('.tmp/artifacts');
  await mkdir(root, { recursive: true });
  const bundle = await mkdtemp(path.join(root, 'Foliole CLI-'));
  try {
    const resources = path.join(bundle, 'Contents/Resources');
    await copyCliScripts(resources);
    const metadata = path.join(resources, 'package.json');
    const descriptor = path.join(bundle, 'agent-control-session.json');
    await writeFile(metadata, JSON.stringify({ version: '1.2.3-test' }));
    await writeFile(descriptor, '{}');
    const bootstrap = path.resolve('scripts/macos/foliole-cli-launcher/bootstrap.cjs');
    const run = command => spawnSync(process.execPath, [bootstrap, command], {
      cwd: bundle,
      encoding: 'utf8',
      timeout: 10_000,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        FOLIOLE_AGENT_SCRIPT: path.join(resources, 'scripts/agent-control/foliole-agent.mjs'),
        FOLIOLE_PRODUCT_METADATA_PATH: metadata,
        FOLIOLE_AGENT_DESCRIPTOR: descriptor
      }
    });
    const version = run('--version');
    expect(version.status, version.stderr).toBe(0);
    expect(JSON.parse(version.stdout).product_version).toBe('1.2.3-test');
    const health = run('health');
    expect(health.status, health.stderr).toBe(3);
    expect(JSON.parse(health.stdout)).toEqual({ error: 'invalid_descriptor' });
  } finally {
    await rm(bundle, { force: true, recursive: true });
  }
});
