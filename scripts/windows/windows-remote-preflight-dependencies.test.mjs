// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, it, vi } from 'vitest';

import {
  ensureWindowsPreflightDependencies, windowsPreflightDependencyCommands
} from './windows-remote-preflight-dependencies.mjs';

it('builds the install command from the requested mode and defaults to npm ci', () => {
  const paths = { repoRoot: 'D:\\C\\foliole', systemNpmCli: 'npm-cli.js' };
  expect(windowsPreflightDependencyCommands(paths)[0].args)
    .toEqual(['npm-cli.js', 'ci', '--offline', '--ignore-scripts', '--registry=https://registry.npmjs.org/',
      '--cache=.tmp/npm-cache']);
  expect(windowsPreflightDependencyCommands(paths, { ciArgs: ['--no-save'], ciCommand: 'install' })[0].args)
    .toEqual(['npm-cli.js', 'install', '--offline', '--ignore-scripts', '--registry=https://registry.npmjs.org/',
      '--cache=.tmp/npm-cache', '--no-save']);
});

it('does not reuse a dependency tree that another install mode left behind', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'foliole-deps-'));
  try {
    fs.writeFileSync(path.join(root, 'package-lock.json'), '{}');
    fs.mkdirSync(path.join(root, 'node_modules'));
    fs.writeFileSync(path.join(root, 'node_modules', '.package-lock.json'), '{}');
    const paths = { repoRoot: root, systemNode: 'node.exe', systemNpmCli: 'npm-cli.js' };
    const marker = path.join(root, '.tmp', 'remote-preflight', 'dependencies.json');
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    const stamp = fs.statSync(path.join(root, 'node_modules', '.package-lock.json')).mtimeMs;
    const lockSha256 = (await import('node:crypto')).createHash('sha256').update('{}').digest('hex');
    fs.writeFileSync(marker, JSON.stringify({ installedStamp: stamp, lockSha256 }));
    const execute = vi.fn();
    await expect(ensureWindowsPreflightDependencies({ execute, fsApi: fs, paths })).resolves
      .toMatchObject({ installed: false });
    expect(execute).not.toHaveBeenCalled();
    // The same lock and tree, but another install mode requested: the install must run again.
    await expect(ensureWindowsPreflightDependencies({
      ciArgs: ['--no-save'], ciCommand: 'install', execute: vi.fn(async () => ({ code: 1, output: 'stop' })),
      fsApi: { ...fs, readFileSync: fs.readFileSync, existsSync: () => false }, paths
    })).rejects.toBeTruthy();
  } finally {
    fs.rmSync(root, { force: true, recursive: true });
  }
});
