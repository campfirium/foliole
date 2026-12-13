#!/usr/bin/env node
/* global console, process, setTimeout */

import { execFileSync } from 'node:child_process';
import { appendFile, readFile } from 'node:fs/promises';
import path from 'node:path';

import { PLAY_PACKAGE, PLAY_TRACK } from './android/play-api.mjs';
import { readPlayPublicStatus } from './android/play-availability-state.mjs';
import { IOS_INVITATION } from './ios/testflight-candidate.mjs';
import { readMobileCandidatePhase } from './mobile/mobile-candidate-phase.mjs';
import {
  createMobileGithubApi, listMobileCandidates, verifyStoredMobileCandidate
} from './mobile/mobile-candidate-store.mjs';
import { queryApple } from './mobile/site-store-status.mjs';
import { syncPlayReleaseStatus, syncTestflightReleaseStatus } from './mobile/sync-testflight-release-status.mjs';
import { findTestflightRegistration } from './mobile/testflight-review-registry.mjs';
import { assertQualityCommandAllowed } from './quality/quality-command-contracts.mjs';
import { resolveReleasePlatformIdentity } from './release-platform-contract.mjs';
import { readPublishableDraft } from './release-publish.mjs';

const REPOSITORY = 'campfirium/foliole';
export const REVIEW_WINDOW_MS = 6 * 60 * 60 * 1000;
export const CHECK_INTERVAL_MS = 10 * 60 * 1000;
const PLAY_URL = `https://play.google.com/apps/testing/${PLAY_PACKAGE}`;
const PROBLEM = new Set(['rejected', 'unavailable', 'missing']);

// channels: one entry per selected store platform, { id, status, registeredAt }. Status follows the website
// projection (available, in-review, verifying, rejected, unavailable); unknown means the query itself failed and
// missing means no review submission was recorded. A store problem never holds publication: it is published with the
// rest and reported afterwards. The review window counts from the later recorded submission.
export function decideHostedPublication({ channels, now, startedAt = now, windowMs = REVIEW_WINDOW_MS }) {
  const problems = channels.filter(channel => PROBLEM.has(channel.status)).map(c => `${c.id} is ${c.status}`);
  const waiting = channels.filter(channel => channel.status !== 'available' && !PROBLEM.has(channel.status));
  if (!waiting.length) {
    return { action: 'publish', problems, reason: problems.length ? 'every other store approved' : 'every store approved' };
  }
  const submittedAt = channels.map(channel => Date.parse(channel.registeredAt ?? '')).filter(Number.isFinite);
  if (waiting.some(channel => !channel.registeredAt)) submittedAt.push(startedAt);
  const deadline = Math.max(...submittedAt) + windowMs;
  if (now >= deadline) {
    return { action: 'publish', problems,
      reason: `review window elapsed; not yet approved: ${waiting.map(c => `${c.id} (${c.status})`).join(', ')}` };
  }
  return { action: 'wait', deadline, problems, reason: waiting.map(channel => `${channel.id} is ${channel.status}`).join(', ') };
}

class InventoryUnavailable extends Error {}

async function observe(label, query, inventory = false) {
  try {
    return await query();
  } catch (error) {
    if (inventory && !(error instanceof InventoryUnavailable)) throw error;
    console.log(`::warning::${label}: store query failed: ${error.message}`);
    return 'unknown';
  }
}

export async function observeStoreChannels({ github, identity, sha, appleQuery = queryApple }) {
  const selected = new Set(identity.intent.selectedPlatforms);
  const version = identity.intent.version;
  const channels = [];
  // Only API failures are temporary. Invalid registration evidence must still stop publication.
  const inventory = async (...args) => {
    try {
      return await github(...args);
    } catch (error) {
      throw new InventoryUnavailable(error.message);
    }
  };
  if (selected.has('ios')) {
    const registration = await observe('ios', () => findTestflightRegistration(inventory, sha, version), true);
    if (registration === 'unknown') channels.push({ id: 'ios', status: 'unknown' });
    else channels.push(registration ? { id: 'ios', registeredAt: registration.registeredAt,
      status: await observe('ios', () => appleQuery(registration)) } : { id: 'ios', status: 'missing' });
  }
  if (selected.has('android')) {
    const candidates = await observe('android', () => listMobileCandidates(inventory, sha), true);
    if (candidates === 'unknown') return [...channels, { id: 'android', status: 'unknown' }];
    const rows = candidates.map(verifyStoredMobileCandidate).filter(row =>
      row.payload.lane === 'release-t7' && row.payload.candidate.version === version &&
      row.payload.candidate.track === PLAY_TRACK && row.payload.candidate.packageName === PLAY_PACKAGE);
    if (rows.length !== 1) {
      console.log(`::warning::android: expected one release Play candidate for ${version}; found ${rows.length}`);
      channels.push({ id: 'android', status: 'missing' });
      return channels;
    }
    const [row] = rows;
    channels.push({ id: 'android', registeredAt: row.created_at, status: await observe('android', async () =>
      ['committed', 'observed'].includes(await readMobileCandidatePhase(github, row.id))
        ? await readPlayPublicStatus(github, row.id) ?? 'verifying' : 'unknown') });
  }
  return channels;
}

function readRelease({ tag, run }) {
  return JSON.parse(run('gh', ['release', 'view', tag, '-R', REPOSITORY,
    '--json', 'isDraft,tagName,targetCommitish'], { encoding: 'utf8' }));
}

function latestTag(run) {
  return JSON.parse(run('gh', ['release', 'view', '-R', REPOSITORY, '--json', 'tagName'], { encoding: 'utf8' })).tagName;
}

function assertOnRelease({ sha, run }) {
  const status = run('gh', ['api', `repos/${REPOSITORY}/compare/${sha}...release`, '--jq', '.status'],
    { encoding: 'utf8' }).trim();
  if (!['ahead', 'identical'].includes(status)) throw new Error('The Draft candidate is no longer on the release branch.');
}

// Swaps the pending download cells of approved stores for their links; the existing store sync repeats this later.
async function syncApprovedCells({ github, version, sha, channels }) {
  const status = id => channels.find(channel => channel.id === id)?.status;
  if (status('ios') === 'available') {
    await syncTestflightReleaseStatus(github, [{ version, releaseSourceSha: sha, status: 'available', url: IOS_INVITATION }]);
  }
  if (status('android') === 'available') {
    await syncPlayReleaseStatus(github,
      [{ version, releaseSourceSha: sha, status: 'available', url: PLAY_URL, releaseLane: 'release-t7' }]);
  }
}

export async function runHostedPublication({
  tag, budgetMs, final = false, cwd = process.cwd(), run = execFileSync, github, now = Date.now, startedAt = now(),
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), appleQuery,
  observeChannels = observeStoreChannels, syncCells = syncApprovedCells
}) {
  const sha = run('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
  const stopAt = now() + budgetMs;
  for (;;) {
    const release = readRelease({ tag, run });
    if (release.tagName !== tag || release.targetCommitish !== sha) {
      throw new Error('The Release no longer targets the checked-out T7 candidate.');
    }
    const draft = release.isDraft ? await readPublishableDraft({ cwd, run, requireReleaseBranch: false }) : undefined;
    if (draft && draft.tag !== tag) throw new Error(`The checked-out candidate is ${draft.tag}, not ${tag}.`);
    if (draft) assertOnRelease({ sha, run });
    const identity = draft?.identity ?? (await readPublishableIdentity({ cwd, run }));
    const channels = await observeChannels({ github, identity, sha, appleQuery });
    if (!release.isDraft) {
      if (latestTag(run) !== tag) throw new Error(`${tag} is public but is not repository latest.`);
      await syncCells({ github, version: identity.intent.version, sha, channels });
      return { state: 'published', reason: 'already public',
        problems: decideHostedPublication({ channels, now: now(), startedAt }).problems };
    }
    const decision = decideHostedPublication({ channels, now: now(), startedAt });
    console.log(`[release-hosted-publish] ${decision.action}: ${decision.reason}`);
    const remaining = stopAt - now();
    // The last job publishes whatever the stores say, so the Draft never stays unpublished after the wait.
    if (decision.action === 'publish' || (final && remaining <= 0)) {
      run('gh', ['release', 'edit', tag, '-R', REPOSITORY, '--draft=false',
        `--latest=${draft.publication.makeLatest}`], { encoding: 'utf8' });
      const published = readRelease({ tag, run });
      if (published.isDraft || latestTag(run) !== tag) {
        throw new Error(`published Release must become repository latest at ${tag}.`);
      }
      await syncCells({ github, version: identity.intent.version, sha, channels });
      return { state: 'published', reason: decision.reason, problems: decision.problems };
    }
    if (remaining <= 0) return { state: 'pending', reason: decision.reason, problems: decision.problems };
    await sleep(Math.max(60 * 1000, Math.min(CHECK_INTERVAL_MS, remaining, decision.deadline - now())));
  }
}

async function readPublishableIdentity({ cwd, run }) { // already public: the Draft checks no longer apply
  const sha = run('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
  const [packageJson, registry, intent] = await Promise.all([
    readFile(path.join(cwd, 'package.json'), 'utf8').then(JSON.parse),
    readFile(path.join(cwd, '.github/release-platforms.json'), 'utf8').then(JSON.parse),
    readFile(path.join(cwd, '.github/release-intent.json'), 'utf8').then(JSON.parse)
  ]);
  return resolveReleasePlatformIdentity({ registry, intent, packageVersion: packageJson.version, sha });
}

function option(args, name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

async function main() {
  assertQualityCommandAllowed('runner:release-hosted-publish');
  if (process.env.GITHUB_REPOSITORY !== REPOSITORY) throw new Error('Hosted publication requires the trusted workflow');
  const args = process.argv.slice(2);
  const tag = option(args, '--tag');
  const budgetMinutes = Number(option(args, '--budget-minutes'));
  if (!/^v\d+\.\d+\.\d+$/u.test(tag ?? '') || !(budgetMinutes > 0)) {
    throw new Error('Usage: release-hosted-publish.mjs --tag v<version> --budget-minutes <n> [--final]');
  }
  const result = await runHostedPublication({ tag, budgetMs: budgetMinutes * 60 * 1000, final: args.includes('--final'),
    startedAt: Number(process.env.REVIEW_WAIT_STARTED_AT) || Date.now(),
    github: createMobileGithubApi(process.env.GH_TOKEN) });
  console.log(`[release-hosted-publish] ${result.state}: ${result.reason}`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `state=${result.state}\n`);
  // Published with a store problem: the run still fails, so the problem reaches GitHub's failed-run notification.
  if (result.state === 'published' && result.problems.length) {
    const message = `${tag} is public, but a store needs attention: ${result.problems.join('; ')}`;
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### ${message}\n`);
    console.log(`::error::${message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  await main().catch(error => {
    console.error(`[release-hosted-publish] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
