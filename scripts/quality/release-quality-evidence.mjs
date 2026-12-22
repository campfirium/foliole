/* global console, process */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// A resumed stage that skips the quality chain in its own run must point at an earlier run of the release
// workflow that accepted the same commit. The packaging jobs of that run may have failed: that is what the
// resume is for, so the run conclusion is not evidence either way.
const FULL_SHA = /^[0-9a-f]{40}$/u;
const RELEASE_WORKFLOW = '.github/workflows/t7-release.yml';
// Its job condition requires the full chain, or the guarded QA reuse, to have passed in the same run.
export const RELEASE_ACCEPTANCE_JOB = 'Release candidate quality / Release candidate quality';
const PAGE_SIZE = 100;

export function selectReleaseQualityRuns(runs, { repository, targetSha, currentRunId }) {
  return runs
    .filter(run => run.path === RELEASE_WORKFLOW && run.head_branch === 'release' && run.head_sha === targetSha
      && run.repository?.full_name === repository && ['push', 'workflow_dispatch'].includes(run.event)
      && run.display_title === `Release (full) @ ${targetSha}` && String(run.id) !== String(currentRunId))
    .sort((left, right) => Number(right.id) - Number(left.id));
}

function ghApi(endpoint) {
  return JSON.parse(execFileSync('gh', ['api', endpoint],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
}

function readAll(api, endpoint, key) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const batch = api(`${endpoint}&per_page=${PAGE_SIZE}&page=${page}`)[key] ?? [];
    items.push(...batch);
    if (batch.length < PAGE_SIZE) return items;
  }
}

export function findReleaseQualityEvidence({ repository, targetSha, currentRunId, api = ghApi }) {
  if (!FULL_SHA.test(targetSha ?? '')) throw new Error('TARGET_SHA must be a full commit SHA');
  const runs = readAll(api,
    `repos/${repository}/actions/workflows/t7-release.yml/runs?branch=release&head_sha=${targetSha}`, 'workflow_runs');
  for (const run of selectReleaseQualityRuns(runs, { repository, targetSha, currentRunId })) {
    const jobs = readAll(api, `repos/${repository}/actions/runs/${run.id}/jobs?filter=latest`, 'jobs');
    if (jobs.some(job => job.name === RELEASE_ACCEPTANCE_JOB && job.conclusion === 'success'
      && job.head_sha === targetSha)) return { runId: String(run.id) };
  }
  throw new Error(`no full release run accepted ${targetSha}; dispatch stage=full instead of resuming`);
}

function main() {
  const targetSha = process.env.TARGET_SHA;
  const { runId } = findReleaseQualityEvidence({
    repository: process.env.GITHUB_REPOSITORY, targetSha, currentRunId: process.env.GITHUB_RUN_ID
  });
  const line = `Release run ${runId} accepted ${targetSha}`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Release quality evidence\n\n${line}\n`);
  console.log(`[release-quality-evidence] ${line}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(`[release-quality-evidence] ${error.message}`);
    process.exitCode = 1;
  }
}
