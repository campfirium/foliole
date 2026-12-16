/* global console, process */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { executeBounded } from './windows-bounded-process.mjs';
import { windowsDevPaths } from './windows-dev-paths.mjs';

// The lockfile is written by the npm pinned in `packageManager`; the npm that
// ships with the Windows system Node rejects it. The Mac transfers that npm and
// Windows runs it with the system Node.
const ARTIFACTS = '.tmp/artifacts';

export function lockedNpmVersion(packageJson) {
  const match = /^npm@(\d+\.\d+\.\d+)(?:\+.+)?$/u.exec(JSON.parse(packageJson).packageManager ?? '');
  if (!match) throw new Error('package.json packageManager must pin an exact npm version');
  return match[1];
}

function archiveName(version) {
  return `windows-npm-cli-${version}.tgz`;
}

function checked(run, command, args, cwd) {
  const result = run(command, args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || result.error || '').trim();
    throw new Error(`${command} ${args[0]} failed while preparing the Windows npm CLI: ${detail}`);
  }
  return result.stdout;
}

export function prepareWindowsLockedNpmArchive({ fsApi = fs, repoRoot, revision, run = spawnSync }) {
  const version = lockedNpmVersion(checked(run, 'git', ['show', `${revision}:package.json`], repoRoot));
  const archive = path.join(repoRoot, ARTIFACTS, archiveName(version));
  if (fsApi.existsSync(archive)) return archive;
  fsApi.mkdirSync(path.dirname(archive), { recursive: true });
  const staging = fsApi.mkdtempSync(path.join(path.dirname(archive), 'windows-npm-cli-pack-'));
  try {
    checked(run, 'npm', ['pack', `npm@${version}`, '--pack-destination', staging,
      '--prefer-offline', '--ignore-scripts'], repoRoot);
    fsApi.renameSync(path.join(staging, `npm-${version}.tgz`), archive);
  } finally {
    fsApi.rmSync(staging, { force: true, recursive: true });
  }
  return archive;
}

export async function transferWindowsLockedNpm({ env, executeScp, fsApi = fs, home, host, repoRoot,
  revision, run, transport }) {
  const archive = prepareWindowsLockedNpmArchive({ fsApi, repoRoot, revision, run });
  await executeScp(['-q', ...transport({ env, fsApi, home, host }).options, archive,
    `${host}:D:/C/foliole/${ARTIFACTS}/${path.basename(archive)}`], { env });
  return archive;
}

// Unpacks the transferred npm for the checked-out candidate and returns its npm-cli.js.
export async function extractWindowsLockedNpmCli({ execute, fsApi, paths }) {
  const version = lockedNpmVersion(fsApi.readFileSync(path.join(paths.repoRoot, 'package.json'), 'utf8'));
  const artifacts = path.join(paths.repoRoot, ARTIFACTS);
  const archive = path.join(artifacts, archiveName(version));
  const stage = 'dependencies-npm';
  if (!fsApi.existsSync(archive)) {
    throw Object.assign(new Error(`npm ${version} was not transferred to ${archive}`), { stage });
  }
  const root = path.join(artifacts, 'windows-npm-cli', version);
  fsApi.rmSync(root, { force: true, recursive: true });
  fsApi.mkdirSync(root, { recursive: true });
  const result = await execute(paths.tarPath, ['-xf', archive, '-C', root], { cwd: paths.repoRoot,
    timeoutCode: `${stage}_timeout`, timeoutMs: 10 * 60_000, windowsHide: true });
  if (result.code !== 0) {
    throw Object.assign(new Error(`${stage} exited ${result.code}`), { output: result.output, stage });
  }
  return path.join(root, 'package', 'bin', 'npm-cli.js');
}

// Prints the npm-cli.js path as the only stdout line, for windows-dev-action.ps1.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    console.log(await extractWindowsLockedNpmCli({ execute: executeBounded, fsApi: fs, paths: windowsDevPaths() }));
  } catch (error) {
    console.error(`[windows-locked-npm] stage=${error.stage ?? 'unknown'} ${error.message}`);
    process.exitCode = 1;
  }
}
