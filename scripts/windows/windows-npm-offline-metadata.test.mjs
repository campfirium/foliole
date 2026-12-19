// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

import { importWindowsNpmMetadata, prepareWindowsNpmMetadata, windowsNpmMetadataName } from
  './windows-npm-offline-metadata.mjs';

const roots = [];
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { force: true, recursive: true })));
function repo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'windows-npm-metadata-'));
  roots.push(root);
  return root;
}
const lockBlob = 'a'.repeat(40);

it('records Windows x64 metadata with the pinned npm once per lock and leaves no staging', () => {
  const repoRoot = repo();
  const run = vi.fn((command, args) => {
    if (command === 'tar' && args[0] === '-cf') fs.writeFileSync(args[1], 'tar');
    return { status: 0, stdout: args[0] === 'show' ? '{"packageManager":"npm@12.2.3"}' : '' };
  });
  const prepare = () => prepareWindowsNpmMetadata({ lockBlob, repoRoot, revision: 'HEAD', run });
  const archive = prepare();
  expect(prepare()).toBe(archive);
  const installs = run.mock.calls.filter(([command]) => command === 'npm');
  expect(installs).toHaveLength(1);
  expect(installs[0][1]).toEqual(expect.arrayContaining(['--package=npm@12.2.3', 'ci', '--dry-run', '--os=win32',
    '--cpu=x64', '--registry=https://registry.npmjs.org/']));
  expect(installs[0][1]).not.toContain('--legacy-peer-deps');
  expect(fs.readdirSync(path.dirname(archive))).toEqual([windowsNpmMetadataName(lockBlob)]);
});

it('keeps no archive when the pinned npm fails', () => {
  const repoRoot = repo();
  const run = (command, args) => command === 'npm' ? { status: 1, stderr: 'npm error offline' }
    : { status: 0, stdout: args[0] === 'show' ? '{"packageManager":"npm@12.2.3"}' : '' };
  expect(() => prepareWindowsNpmMetadata({ lockBlob, repoRoot, revision: 'HEAD', run })).toThrow('npm error offline');
  expect(fs.readdirSync(path.join(repoRoot, '.tmp', 'artifacts'))).toEqual([]);
});

it('extracts the transferred metadata into the repository npm cache and reports a missing transfer', async () => {
  const repoRoot = repo();
  const extract = vi.fn(async () => {});
  await expect(importWindowsNpmMetadata({ extract, fsApi: fs, lockBlob, repoRoot })).rejects.toThrow('was not transferred');
  const archive = path.join(repoRoot, '.tmp', 'artifacts', windowsNpmMetadataName(lockBlob));
  fs.mkdirSync(path.dirname(archive), { recursive: true });
  fs.writeFileSync(archive, 'tar');
  await importWindowsNpmMetadata({ extract, fsApi: fs, lockBlob, repoRoot });
  expect(extract).toHaveBeenCalledWith(archive, path.join(repoRoot, '.tmp', 'npm-cache'));
});
