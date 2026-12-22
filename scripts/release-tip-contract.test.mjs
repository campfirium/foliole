// @vitest-environment node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';

import { assertReleaseTip } from './release-tip-contract.mjs';

const roots = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function commit(cwd, files) {
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), content);
  }
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', 'change');
  return git(cwd, 'rev-parse', 'HEAD');
}

function repo() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'release-tip-'));
  roots.push(cwd);
  git(cwd, 'init', '-q', '-b', 'release');
  git(cwd, 'config', 'user.email', 'test@example.invalid');
  git(cwd, 'config', 'user.name', 'Test');
  return { cwd, targetSha: commit(cwd, { 'src/a.ts': '1' }) };
}

it('accepts the candidate itself and metadata-only commits on top of it', () => {
  const { cwd, targetSha } = repo();
  expect(assertReleaseTip({ cwd, targetSha, tipSha: targetSha })).toEqual({ advanced: false });
  commit(cwd, { 'releases/github/v1.md': 'body' });
  const tipSha = commit(cwd, { 'releases/notes/zh 说明.json': '{}', 'releases/update-manifest.json': '{}' });
  expect(assertReleaseTip({ cwd, targetSha, tipSha })).toEqual({ advanced: true });
});

it.each(['src/a.ts', 'releases/other.json', 'releases/notes.md'])('refuses a tip that changes %s', file => {
  const { cwd, targetSha } = repo();
  commit(cwd, { [file]: '2' });
  const tipSha = commit(cwd, { 'releases/notes/en.json': '{}' });
  expect(() => assertReleaseTip({ cwd, targetSha, tipSha })).toThrow(file);
});

it('refuses a product change that was reverted, a rewritten branch and a missing tip', () => {
  const { cwd, targetSha } = repo();
  commit(cwd, { 'src/a.ts': '2' });
  const reverted = commit(cwd, { 'src/a.ts': '1' });
  expect(() => assertReleaseTip({ cwd, targetSha, tipSha: reverted })).toThrow('src/a.ts');
  git(cwd, 'checkout', '-q', '--orphan', 'other');
  const rewritten = commit(cwd, { 'releases/notes/en.json': '{}' });
  expect(() => assertReleaseTip({ cwd, targetSha, tipSha: rewritten })).toThrow('does not contain the candidate');
  expect(() => assertReleaseTip({ cwd, targetSha, tipSha: '' })).toThrow('full commit SHAs');
});
