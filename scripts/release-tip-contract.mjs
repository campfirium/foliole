/* global console, process */
import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Same paths as `paths-ignore` in t7-release.yml: a push that only touches them starts no release run, so it
// cannot replace the candidate being packaged and must not fail its assembly either.
export const RELEASE_METADATA_PATHS = ['releases/github/**', 'releases/notes/**', 'releases/update-manifest.json'];
const FULL_SHA = /^[0-9a-f]{40}$/u;

export function isReleaseMetadataPath(file) {
  return RELEASE_METADATA_PATHS.some(pattern => pattern.endsWith('/**')
    ? file.startsWith(pattern.slice(0, -2)) : file === pattern);
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Accepts the candidate itself as the release tip, or a tip that only adds release metadata on top of it. */
export function assertReleaseTip({ cwd = process.cwd(), targetSha, tipSha }) {
  if (!FULL_SHA.test(targetSha ?? '') || !FULL_SHA.test(tipSha ?? '')) {
    throw new Error('the candidate and the release tip must be full commit SHAs');
  }
  if (tipSha === targetSha) return { advanced: false };
  try {
    git(cwd, 'merge-base', '--is-ancestor', targetSha, tipSha);
  } catch {
    throw new Error(`release tip ${tipSha} does not contain the candidate ${targetSha}`);
  }
  // Per commit, not the net difference: a product change that a later commit reverts may still have started its own run.
  const files = git(cwd, 'log', '-m', '-z', '--format=', '--name-only', '--no-renames', `${targetSha}..${tipSha}`)
    .split('\0').map(file => file.trim()).filter(Boolean);
  const product = [...new Set(files)].filter(file => !isReleaseMetadataPath(file));
  if (product.length) {
    throw new Error(`release moved past the candidate with product changes: ${product.slice(0, 5).join(', ')}`);
  }
  return { advanced: true };
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  try {
    const { TARGET_SHA: targetSha, RELEASE_TIP_SHA: tipSha } = process.env;
    const { advanced } = assertReleaseTip({ targetSha, tipSha });
    console.log(`[release-tip-contract] ${advanced ? `${tipSha} only adds release metadata to` : 'release tip is'} ${targetSha}`);
  } catch (error) {
    console.error(`[release-tip-contract] ${error.message}`);
    process.exitCode = 1;
  }
}
