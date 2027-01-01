// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { RELEASE_ITEMS, recordPreparation } from './release-preparation.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AFFECTED_VALIDATION_SCRIPT = path.join(REPO_ROOT, 'scripts', 'pre-push-affected-validation.mjs');
const AFFECTED_VALIDATION_TIMEOUT_MS = 30_000;

function runCommand(command, args, cwd, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd });
    let stdout = '';
    let stderr = '';
    child.stdin.on('error', (error) => {
      if (error.code !== 'EPIPE') {
        throw error;
      }
    });
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      resolve({ code: code ?? 1, stderr, stdout });
    });
    child.stdin.end(options.input ?? '');
  });
}

async function createRepo() {
  const repoDir = await mkdtemp(path.join(os.tmpdir(), 'pre-push-affected-'));
  await runCommand('git', ['init'], repoDir);
  await runCommand('git', ['config', 'user.name', 'Affected Test'], repoDir);
  await runCommand('git', ['config', 'user.email', 'affected@example.com'], repoDir);
  await mkdir(path.join(repoDir, 'scripts'), { recursive: true });
  await mkdir(path.join(repoDir, '.github'));
  await writeFile(path.join(repoDir, '.github', 'release-intent.json'), '{"version":"0.7.1"}\n', 'utf8');
  await writeFile(path.join(repoDir, 'package.json'), JSON.stringify({
    scripts: {
      'check:android-boundary': 'node scripts/mock-android-boundary.mjs',
      'check:release-candidate': 'node scripts/mock-release-candidate.mjs'
    }
  }), 'utf8');
  await writeFile(
    path.join(repoDir, 'scripts', 'mock-release-candidate.mjs'),
    'import { appendFileSync } from "node:fs"; appendFileSync("calls.log", "release-candidate\\n");\n',
    'utf8'
  );
  await writeFile(
    path.join(repoDir, 'scripts', 'mock-android-boundary.mjs'),
    'import { appendFileSync } from "node:fs"; appendFileSync("calls.log", "android-boundary\\n");\n',
    'utf8'
  );
  return repoDir;
}

async function commitAll(repoDir, message) {
  await runCommand('git', ['add', '.'], repoDir);
  await runCommand('git', ['commit', '-m', message], repoDir);
  return (await runCommand('git', ['rev-parse', 'HEAD'], repoDir)).stdout.trim();
}

function settlePreparation(cwd, sha) {
  for (const item of Object.keys(RELEASE_ITEMS)) {
    recordPreparation({ cwd, target: '0.7.1', item, status: 'done', note: 'test', sha });
  }
}

describe('pre-push affected validation', () => {
  it('checks release identity without revalidating already-pushed history', { meta: { calibratedMs: AFFECTED_VALIDATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    try {
      await mkdir(path.join(repoDir, 'electron', 'database'), { recursive: true });
      await writeFile(path.join(repoDir, 'electron', 'database', 'syncPackBuilder.ts'), 'export const value = 1;\n');
      const localSha = await commitAll(repoDir, '000001 remote history');
      await runCommand('git', ['update-ref', 'refs/remotes/origin/dev', localSha], repoDir);

      settlePreparation(repoDir, localSha);
      const result = await runCommand('node', [AFFECTED_VALIDATION_SCRIPT], repoDir, {
        input: `refs/heads/release ${localSha} refs/heads/release ${'0'.repeat(40)}\n`
      });

      expect(result.code, result.stderr).toBe(0);
      expect(await readFile(path.join(repoDir, 'calls.log'), 'utf8')).toBe('release-candidate\n');
    } finally {
      await rm(repoDir, { recursive: true, force: true });
    }
  });

  it('checks only release files after the pushed dev base', { meta: { calibratedMs: AFFECTED_VALIDATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    try {
      await mkdir(path.join(repoDir, 'electron', 'database'), { recursive: true });
      await writeFile(path.join(repoDir, 'electron', 'database', 'syncPackBuilder.ts'), 'export const value = 1;\n');
      const remoteSha = await commitAll(repoDir, '000001 remote history');
      await runCommand('git', ['update-ref', 'refs/remotes/origin/dev', remoteSha], repoDir);
      await writeFile(path.join(repoDir, 'RELEASE.md'), '0.7.1\n');
      const localSha = await commitAll(repoDir, '000002 start release');

      settlePreparation(repoDir, localSha);
      const result = await runCommand('node', [AFFECTED_VALIDATION_SCRIPT], repoDir, {
        input: `refs/heads/release ${localSha} refs/heads/release ${'0'.repeat(40)}\n`
      });

      expect(result.code, result.stderr).toBe(0);
      expect(await readFile(path.join(repoDir, 'calls.log'), 'utf8')).toBe('release-candidate\n');
    } finally {
      await rm(repoDir, { recursive: true, force: true });
    }
  });

  it('accepts historical sync paths without a retired test command', { meta: { calibratedMs: AFFECTED_VALIDATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    try {
      await writeFile(path.join(repoDir, 'README.md'), 'seed\n');
      const remoteSha = await commitAll(repoDir, '000001 seed');
      await mkdir(path.join(repoDir, 'electron', 'database'), { recursive: true });
      await writeFile(path.join(repoDir, 'electron', 'database', 'syncPackBuilder.ts'), 'export const value = 1;\n');
      await mkdir(path.join(repoDir, 'src', 'shared', 'platform'), { recursive: true });
      await writeFile(path.join(repoDir, 'src', 'shared', 'platform', 'companionSyncPackApply.ts'), 'export const value = 1;\n');
      const localSha = await commitAll(repoDir, '000002 sync pack');

      const result = await runCommand('node', [AFFECTED_VALIDATION_SCRIPT], repoDir, {
        input: `refs/heads/main ${localSha} refs/heads/main ${remoteSha}\n`
      });

      expect(result.code).toBe(0);
      await expect(readFile(path.join(repoDir, 'calls.log'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await rm(repoDir, { recursive: true, force: true });
    }
  });

  it('does not run release candidate checks for ordinary dev pushes', { meta: { calibratedMs: AFFECTED_VALIDATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    try {
      await writeFile(path.join(repoDir, 'README.md'), 'seed\n');
      const remoteSha = await commitAll(repoDir, '000001 seed');
      await writeFile(path.join(repoDir, 'README.md'), 'changed\n');
      const localSha = await commitAll(repoDir, '000002 change');

      const result = await runCommand('node', [AFFECTED_VALIDATION_SCRIPT], repoDir, {
        input: `refs/heads/dev ${localSha} refs/heads/dev ${remoteSha}\n`
      });

      expect(result.code).toBe(0);
      await expect(readFile(path.join(repoDir, 'calls.log'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await rm(repoDir, { recursive: true, force: true });
    }
  });

  it('runs Android boundary checks when pushed commits affect Android sync Java', { meta: { calibratedMs: AFFECTED_VALIDATION_TIMEOUT_MS } }, async () => {
    const repoDir = await createRepo();
    try {
      await writeFile(path.join(repoDir, 'README.md'), 'seed\n');
      const remoteSha = await commitAll(repoDir, '000001 seed');
      await mkdir(path.join(repoDir, 'android/app/src/main/java/com/foliole/android'), { recursive: true });
      await writeFile(
        path.join(repoDir, 'android/app/src/main/java/com/foliole/android/FolioleCompanionSyncNodeVersionStore.java'),
        'final class FolioleCompanionSyncNodeVersionStore {}\n'
      );
      const localSha = await commitAll(repoDir, '000002 android sync');

      const result = await runCommand('node', [AFFECTED_VALIDATION_SCRIPT], repoDir, {
        input: `refs/heads/main ${localSha} refs/heads/main ${remoteSha}\n`
      });

      expect(result.code).toBe(0);
      expect(await readFile(path.join(repoDir, 'calls.log'), 'utf8')).toContain('android-boundary');
    } finally {
      await rm(repoDir, { recursive: true, force: true });
    }
  });
});
