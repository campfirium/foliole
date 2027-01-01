// @vitest-environment node
/* global process */

import { chmod, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOK_NAMES = ['commit-msg', 'pre-commit', 'pre-push'];
const FILE_BUDGET_SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'check-file-budget.mjs');
const AFFECTED_VALIDATION_SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'pre-push-affected-validation.mjs');
const CRITICAL_TEST_ROUTES_SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'quality', 'quality-critical-test-routes.mjs');
const STAGED_SCOPE_SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'git', 'check-staged-scope.mjs');
const FIX_TEST_SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'git', 'check-fix-has-test.mjs');
const REMOTE_COMMIT_SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'git', 'remote-commit.mjs');
const PATH_DOMAINS_SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'lib', 'path-domains.mjs');
const PATH_DOMAIN_REGISTRY_PATH = path.join(REPO_ROOT, 'scripts', 'lib', 'path-domain-registry.mjs');
const TERMS_DIR = path.join(REPO_ROOT, 'scripts', 'terminology');
const HOOK_INTEGRATION_TIMEOUT_MS = 30_000;
const tempDirs = [];

function runCommand(command, args, cwd, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: options.env ?? process.env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
    if (options.input) {
      child.stdin.write(options.input);
    }
    child.stdin.end();
  });
}

async function createRepo() {
  const repoDir = await mkdtemp(path.join(os.tmpdir(), 'foliole-hooks-'));
  tempDirs.push(repoDir);
  await runCommand('git', ['init'], repoDir);
  await runCommand('git', ['config', 'user.name', 'Hook Test'], repoDir);
  await runCommand('git', ['config', 'user.email', 'hooks@example.com'], repoDir);
  await mkdir(path.join(repoDir, '.githooks'), { recursive: true });
  await mkdir(path.join(repoDir, 'scripts'), { recursive: true });
  await mkdir(path.join(repoDir, 'scripts', 'git'), { recursive: true });
  await mkdir(path.join(repoDir, 'scripts', 'lib'), { recursive: true });
  await mkdir(path.join(repoDir, 'scripts', 'quality'), { recursive: true });
  await copyFile(STAGED_SCOPE_SCRIPT_PATH, path.join(repoDir, 'scripts', 'git', 'check-staged-scope.mjs'));
  await copyFile(FIX_TEST_SCRIPT_PATH, path.join(repoDir, 'scripts', 'git', 'check-fix-has-test.mjs'));
  await copyFile(REMOTE_COMMIT_SCRIPT_PATH, path.join(repoDir, 'scripts', 'git', 'remote-commit.mjs'));
  await copyFile(FILE_BUDGET_SCRIPT_PATH, path.join(repoDir, 'scripts', 'check-file-budget.mjs'));
  await copyFile(AFFECTED_VALIDATION_SCRIPT_PATH, path.join(repoDir, 'scripts', 'pre-push-affected-validation.mjs'));
  await copyFile(CRITICAL_TEST_ROUTES_SCRIPT_PATH, path.join(repoDir, 'scripts', 'quality', 'quality-critical-test-routes.mjs'));
  await copyFile(PATH_DOMAINS_SCRIPT_PATH, path.join(repoDir, 'scripts', 'lib', 'path-domains.mjs'));
  await copyFile(PATH_DOMAIN_REGISTRY_PATH, path.join(repoDir, 'scripts', 'lib', 'path-domain-registry.mjs'));
  await mkdir(path.join(repoDir, 'scripts', 'terminology'), { recursive: true });
  for (const name of ['check-terms.mjs', 'terms.json']) {
    await copyFile(path.join(TERMS_DIR, name), path.join(repoDir, 'scripts', 'terminology', name));
  }
  for (const name of ['release-preparation.mjs', 'quality/release-quality-reuse.mjs', 'quality/chain-verdict.mjs',
    'quality/chain-verdict-read.mjs', 'quality/test-only-files.mjs']) {
    await copyFile(path.join(REPO_ROOT, 'scripts', name), path.join(repoDir, 'scripts', name));
  }
  await chmod(path.join(repoDir, 'scripts', 'pre-push-affected-validation.mjs'), 0o755);
  await writeFile(
    path.join(repoDir, 'scripts', 'lint-changed.mjs'),
    '#!/usr/bin/env bash\nexit 0\n',
    { encoding: 'utf8', mode: 0o755 }
  );
  await Promise.all(
    HOOK_NAMES.map(async (name) => {
      const hookPath = path.join(repoDir, '.githooks', name);
      await copyFile(path.join(REPO_ROOT, '.githooks', name), hookPath);
      await chmod(hookPath, 0o755);
    })
  );
  await runCommand('git', ['config', 'core.hooksPath', '.githooks'], repoDir);
  return repoDir;
}

async function commitFile(repoDir, file, body, message) {
  await writeFile(path.join(repoDir, file), body);
  await runCommand('git', ['add', file], repoDir);
  return runCommand('git', ['commit', '-m', message], repoDir);
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('git hooks', () => {
  it('blocks forced .lab files from entering commits', { meta: { calibratedMs: HOOK_INTEGRATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    await writeFile(path.join(repoDir, '.gitignore'), '.lab/\n');
    await writeFile(path.join(repoDir, 'tracked.txt'), 'seed\n');
    await runCommand('git', ['add', '.gitignore', 'tracked.txt'], repoDir);
    await expect(runCommand('git', ['commit', '-m', 'seed'], repoDir)).resolves.toMatchObject({ code: 0 });

    await mkdir(path.join(repoDir, '.lab'), { recursive: true });
    await writeFile(path.join(repoDir, '.lab', 'memo.md'), 'local memo\n');
    await runCommand('git', ['add', '-f', '.lab/memo.md'], repoDir);

    const result = await runCommand('git', ['commit', '-m', 'force lab file'], repoDir);

    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain('refusing to commit .lab files');
    expect(result.stderr).toContain('.lab/memo.md');
  });

  it('keeps pre-commit limited to the local lab guard', { meta: { calibratedMs: HOOK_INTEGRATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();

    const result = await commitFile(repoDir, 'tracked.txt', 'content\n', 'seed');

    expect(result.code, result.stderr).toBe(0);
    expect(result.stderr).not.toContain('pre-commit-validation');
  });

  it('blocks new locale copy that uses a rejected product word', { meta: { calibratedMs: HOOK_INTEGRATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    await expect(commitFile(repoDir, 'a.txt', 'a\n', 'seed')).resolves.toMatchObject({ code: 0 });
    await mkdir(path.join(repoDir, 'src', 'shared', 'localization', 'locales'), { recursive: true });
    const catalog = 'src/shared/localization/locales/enSample.ts';

    const blocked = await commitFile(repoDir, catalog, "export const X = {\n  'a.b': 'Delete its children',\n};\n", 'add copy');
    expect(blocked.code).not.toBe(0);
    expect(blocked.stderr).toContain('"children"');

    const allowed = await commitFile(repoDir, catalog, "export const X = {\n  'a.b': 'Delete its topics',\n};\n", 'add copy');
    expect(allowed.code, allowed.stderr).toBe(0);
  });

  it('keeps another session\'s staged files out of a shared-checkout commit', { meta: { calibratedMs: HOOK_INTEGRATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    await writeFile(path.join(repoDir, 'other.txt'), 'seed\n');
    await expect(commitFile(repoDir, 'mine.txt', 'seed\n', 'seed')).resolves.toMatchObject({ code: 0 });
    await runCommand('git', ['add', 'other.txt'], repoDir);
    await runCommand('git', ['commit', '-m', 'other seed'], repoDir);
    await runCommand('git', ['config', 'foliole.pathScopedCommits', 'true'], repoDir);

    await writeFile(path.join(repoDir, 'other.txt'), 'other session\n');
    await runCommand('git', ['add', 'other.txt'], repoDir);
    await writeFile(path.join(repoDir, 'mine.txt'), 'mine\n');
    await runCommand('git', ['add', 'mine.txt'], repoDir);

    const plain = await runCommand('git', ['commit', '-m', 'mine'], repoDir);
    expect(plain.code).not.toBe(0);
    expect(plain.stderr).toContain('commit with explicit paths');

    const declared = await runCommand('git', ['commit', '-m', 'mine'], repoDir, {
      env: { ...process.env, FOLIOLE_COMMIT_PATHS: 'mine.txt' },
    });
    expect(declared.code).not.toBe(0);
    expect(declared.stderr).toContain('other.txt');

    const scoped = await runCommand('git', ['commit', '-m', 'mine', '--', 'mine.txt'], repoDir);
    expect(scoped.code, scoped.stderr).toBe(0);
    expect((await runCommand('git', ['show', '--name-only', '--pretty=', 'HEAD'], repoDir)).stdout.trim()).toBe('mine.txt');
    expect((await runCommand('git', ['diff', '--cached', '--name-only'], repoDir)).stdout.trim()).toBe('other.txt');

    const whole = await runCommand('git', ['commit', '-m', 'other'], repoDir, {
      env: { ...process.env, FOLIOLE_COMMIT_WHOLE_INDEX: '1' },
    });
    expect(whole.code, whole.stderr).toBe(0);
  });

  it('does not depend on an external cat binary in pre-push', { meta: { calibratedMs: HOOK_INTEGRATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    await expect(commitFile(repoDir, 'a.txt', 'a\n', 'seed')).resolves.toMatchObject({ code: 0 });
    const fakeBin = path.join(repoDir, 'fake-bin');
    await mkdir(fakeBin, { recursive: true });
    await writeFile(path.join(fakeBin, 'cat'), '#!/usr/bin/env bash\necho BAD_CAT_USED >&2\nexit 126\n', { mode: 0o755 });

    const head = (await runCommand('git', ['rev-parse', 'HEAD'], repoDir)).stdout.trim();
    const hook = path.join(repoDir, '.githooks', 'pre-push');
    const result = await runCommand('bash', [hook], repoDir, {
      env: { ...process.env, PATH: `${fakeBin}${path.delimiter}${process.env.PATH}` },
      input: `refs/heads/main ${head} refs/heads/main ${'0'.repeat(40)}\n`
    });

    expect(result.code, result.stderr).toBe(0);
    expect(result.stderr).not.toContain('BAD_CAT_USED');
  });
});
