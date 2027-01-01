/* global process */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { lockedNpmVersion } from './windows-locked-npm.mjs';

// npm re-resolves locked peers that fall outside their declared range, which
// needs registry metadata the tarballs do not carry. The Mac records exactly the
// metadata the pinned npm asks for, and Windows reads it from its npm cache.
export const WINDOWS_NPM_REGISTRY_ARG = '--registry=https://registry.npmjs.org/';
// The offline import fills this cache inside the Windows checkout; every offline install must read the same one.
export const WINDOWS_NPM_CACHE_ARG = '--cache=.tmp/npm-cache';
const ARTIFACTS = '.tmp/artifacts';
const INSTALL_INPUTS = ['package.json', 'package-lock.json', '.npmrc', 'electron/native'];

export function windowsNpmMetadataName(lockBlob) {
  return `windows-npm-metadata-${lockBlob}.tar`;
}

function checked(run, command, args, options) {
  const result = run(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error || '').trim().split('\n').slice(-3).join(' ');
    throw new Error(`${command} ${args[0]} failed while preparing the Windows npm metadata: ${detail}`);
  }
  return result.stdout;
}

export function prepareWindowsNpmMetadata({ fsApi = fs, lockBlob, repoRoot, revision, run = spawnSync }) {
  const artifacts = path.join(repoRoot, ARTIFACTS);
  const archive = path.join(artifacts, windowsNpmMetadataName(lockBlob));
  if (fsApi.existsSync(archive)) return archive;
  const version = lockedNpmVersion(checked(run, 'git', ['show', `${revision}:package.json`], { cwd: repoRoot }));
  fsApi.mkdirSync(artifacts, { recursive: true });
  const root = fsApi.mkdtempSync(path.join(artifacts, 'windows-npm-metadata-pack-'));
  try {
    const source = path.join(root, 'source');
    const cache = path.join(root, 'cache');
    fsApi.mkdirSync(source);
    checked(run, 'git', ['archive', '--format=tar', '-o', path.join(root, 'source.tar'), revision, ...INSTALL_INPUTS],
      { cwd: repoRoot });
    checked(run, 'tar', ['-xf', path.join(root, 'source.tar'), '-C', source], { cwd: repoRoot });
    checked(run, 'npm', ['exec', '--yes', `--package=npm@${version}`, '--', 'npm', 'ci', '--dry-run',
      '--ignore-scripts', '--os=win32', '--cpu=x64', WINDOWS_NPM_REGISTRY_ARG, `--cache=${cache}`], { cwd: source });
    fsApi.mkdirSync(path.join(cache, '_cacache'), { recursive: true });
    checked(run, 'tar', ['-cf', `${archive}.partial`, '-C', cache, '_cacache'],
      { cwd: repoRoot, env: { ...process.env, COPYFILE_DISABLE: '1' } });
    fsApi.renameSync(`${archive}.partial`, archive);
  } finally {
    fsApi.rmSync(root, { force: true, recursive: true });
  }
  return archive;
}

// Runs before the tarballs are added, so their cache entries are never replaced.
export async function importWindowsNpmMetadata({ extract, fsApi, lockBlob, repoRoot }) {
  const archive = path.join(repoRoot, ARTIFACTS, windowsNpmMetadataName(lockBlob));
  if (!fsApi.existsSync(archive)) throw new Error(`npm metadata for lock ${lockBlob} was not transferred to ${archive}`);
  const cache = path.join(repoRoot, '.tmp', 'npm-cache');
  fsApi.mkdirSync(cache, { recursive: true });
  await extract(archive, cache);
}
