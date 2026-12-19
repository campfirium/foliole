// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';

import { lockedNpmVersion, transferWindowsLockedNpm } from './windows-locked-npm.mjs';

const roots = [];
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { force: true, recursive: true })));

it('reads the exact npm version from packageManager', () => {
  expect(lockedNpmVersion('{"packageManager":"npm@12.2.3"}')).toBe('12.2.3');
  expect(lockedNpmVersion('{"packageManager":"npm@12.2.3+sha512.abc"}')).toBe('12.2.3');
  expect(() => lockedNpmVersion('{}')).toThrow('packageManager');
});

it('packs the npm of the candidate once on Mac and ships it over LAN', async () => {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'windows-locked-npm-'));
  roots.push(repoRoot);
  const run = vi.fn((command, args) => {
    if (command === 'git') return { status: 0, stdout: '{"packageManager":"npm@12.2.3"}' };
    fs.writeFileSync(path.join(args[args.indexOf('--pack-destination') + 1], 'npm-12.2.3.tgz'), 'npm');
    return { status: 0, stdout: '' };
  });
  const executeScp = vi.fn();
  const options = { env: {}, executeScp, host: 'dev@win', repoRoot, revision: 'refs/heads/dev', run,
    transport: () => ({ options: ['-i', 'key'] }) };
  await transferWindowsLockedNpm(options);
  await transferWindowsLockedNpm(options);
  const packs = run.mock.calls.filter(([command]) => command === 'npm');
  expect(packs).toHaveLength(1);
  expect(packs[0][1].slice(0, 2)).toEqual(['pack', 'npm@12.2.3']);
  expect(run).toHaveBeenCalledWith('git', ['show', 'refs/heads/dev:package.json'], expect.anything());
  const local = path.join(repoRoot, '.tmp', 'artifacts', 'windows-npm-cli-12.2.3.tgz');
  expect(executeScp).toHaveBeenCalledWith(['-q', '-i', 'key', local,
    'dev@win:D:/C/foliole/.tmp/artifacts/windows-npm-cli-12.2.3.tgz'], { env: {} });
  expect(fs.readdirSync(path.dirname(local))).toEqual(['windows-npm-cli-12.2.3.tgz']);
});

it('runs the internal-install dependency install with the locked npm', () => {
  const source = fs.readFileSync('scripts/windows/windows-dev-action.ps1', 'utf8');
  expect(source).not.toContain('$systemNpmCli ci');
  expect(source).toContain('$lockedNpmCli = & $systemNode $lockedNpm');
  expect(source).toContain('& $systemNode $npmImporter $lockedNpmCli');
  expect(source).toContain('& $systemNode $lockedNpmCli ci --offline --ignore-scripts --registry=https://registry.npmjs.org/');
});
