#!/usr/bin/env node
/* global console, process */

import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { resolveReleasePlatformIdentity } from './release-platform-contract.mjs';
import { assertT7Publication } from './release-publication-contract.mjs';
import { assertQualityCommandAllowed } from './quality/quality-command-contracts.mjs';
import { readReleaseDownloadPreview } from './release-download-preview.mjs';
import { assertReleaseDownloadTable } from './release-download-table.mjs';

const REPOSITORY = 'campfirium/foliole';
export const HOSTED_PUBLISH_WORKFLOW = 'release-publish.yml';

function json(command, args, cwd, run) {
  return JSON.parse(run(command, args, { cwd, encoding: 'utf8' }));
}

// Verifies the approved unpublished Draft against the checked-out T7 candidate. Locally the checkout must be the
// release branch; the hosted workflow checks out the Draft's target commit instead.
export async function readPublishableDraft({ cwd = process.cwd(), run = execFileSync, requireReleaseBranch = true } = {}) {
  if (requireReleaseBranch) {
    const branch = run('git', ['branch', '--show-current'], { cwd, encoding: 'utf8' }).trim();
    if (branch !== 'release') throw new Error('public transition requires the exact release branch.');
  }
  const sha = run('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
  const [packageJson, registry, intent, manifest] = await Promise.all([
    readFile(path.join(cwd, 'package.json'), 'utf8').then(JSON.parse),
    readFile(path.join(cwd, '.github/release-platforms.json'), 'utf8').then(JSON.parse),
    readFile(path.join(cwd, '.github/release-intent.json'), 'utf8').then(JSON.parse),
    readFile(path.join(cwd, 'releases/update-manifest.json'), 'utf8').then(JSON.parse)
  ]);
  const identity = resolveReleasePlatformIdentity({
    registry, intent, packageVersion: packageJson.version, sha
  });
  const publication = assertT7Publication(identity, manifest);
  const tag = `v${identity.intent.version}`;
  const candidate = json('gh', [
    'release', 'view', tag, '-R', REPOSITORY,
    '--json', 'assets,body,isDraft,tagName,targetCommitish,url'
  ], cwd, run);
  if (candidate.tagName !== tag || candidate.isDraft !== true) {
    throw new Error('public transition requires the approved unpublished Draft.');
  }
  const downloads = await readReleaseDownloadPreview({ cwd, run, identity, manifest, candidate: {
    draft: candidate.isDraft, tag_name: candidate.tagName, target_commitish: candidate.targetCommitish,
    assets: candidate.assets
  } });
  assertReleaseDownloadTable(candidate.body, downloads);
  return { candidate, identity, publication, sha, tag };
}

// Hands the verified Draft to the hosted workflow, which waits for store review and publishes.
export async function startHostedPublication({ cwd = process.cwd(), run = execFileSync } = {}) {
  const { tag, sha } = await readPublishableDraft({ cwd, run });
  run('gh', [
    'workflow', 'run', HOSTED_PUBLISH_WORKFLOW, '-R', REPOSITORY, '--ref', 'release', '-f', `tag=${tag}`
  ], { cwd, encoding: 'utf8' });
  return { sha, tag };
}

async function main() {
  assertQualityCommandAllowed('release-control:publish', {
    owner: process.env.FOLIOLE_RELEASE_OWNER,
    state: process.env.FOLIOLE_RELEASE_STATE
  });
  const result = await startHostedPublication();
  console.log(`[release-publish] status: HANDED-OFF tag=${result.tag} workflow=${HOSTED_PUBLISH_WORKFLOW}`);
  console.log(`[release-publish] find the run: gh run list -R ${REPOSITORY} --workflow ${HOSTED_PUBLISH_WORKFLOW} --branch release -L 1`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  await main().catch((error) => {
    console.error(`[release-publish] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
