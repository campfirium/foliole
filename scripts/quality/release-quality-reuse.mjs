/* global console, process */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { QA_BASELINE_REUSE, RELEASE_LANE, RELEASE_OWN_STAGES, fullChainStages } from './chain-verdict.mjs';
import { consumeChainVerdict, readChainEvidence } from './chain-verdict-read.mjs';
import { isTestOnlyFile } from './test-only-files.mjs';

// A release candidate may reuse a hosted full QA pass only when everything it adds on
// top of that exact commit is release-only content. Any doubt falls back to the full chain.
const FULL_SHA = /^[0-9a-f]{40}$/u;
const RUN_ID = /^\d+$/u;
const INTENT_PATH = '.github/release-intent.json';
const RELEASE_WORKFLOW = '.github/workflows/t7-release.yml';
const FULL_RELEASE_TITLE = 'Release (full) @ ';
// Non-release full chains run the same stages except RELEASE_OWN_STAGES, which the release reruns.
export const REUSABLE_QUALITY_SOURCES = [
  { path: '.github/workflows/remote-quality.yml', lanes: ['dev-remote', 'qa-mobile-beta'] },
  { path: '.github/workflows/t7-hosted-quality.yml', lanes: ['dev-t7'] }
];
// The one line shape through which each native project carries the release version.
const NATIVE_VERSION_LINES = {
  'android/app/build.gradle': /^( *versionName providers\.gradleProperty\("folioleVersionName"\)\.getOrElse\(")\d+\.\d+\.\d+("\))$/gmu,
  'ios/App/App.xcodeproj/project.pbxproj': /^(\t*MARKETING_VERSION = )\d+\.\d+\.\d+(;)$/gmu
};
const LOCALE_ROOT = 'src/shared/localization/locales/';
// English and Simplified Chinese sources are TypeScript; only generated JSON catalogs qualify.
const SOURCE_LOCALE_DIRECTORIES = new Set(['en', 'zh-Hans', 'zhHans']);

export function classifyReleasePath(file) {
  if (file === INTENT_PATH) return 'release';
  // Electron ships this Worker as an executable resource alongside the app.
  if (file === 'docs/cloud-fetching/worker.js') return 'other';
  // The help shipped in the app is generated from these, and only a reused stage checks that they match.
  if (file.startsWith('docs/help/') || file.startsWith('docs/knowledge/')) return 'other';
  if (file.startsWith('docs/') || file.startsWith('releases/')) return 'release';
  if (file === 'package.json' || file === 'package-lock.json' || Object.hasOwn(NATIVE_VERSION_LINES, file)) return 'version';
  if (file.startsWith(LOCALE_ROOT) && file.endsWith('.json')) {
    const parts = file.slice(LOCALE_ROOT.length).split('/');
    if (parts.length === 2 && !SOURCE_LOCALE_DIRECTORIES.has(parts[0])) return 'localization';
  }
  return 'other';
}

function withoutVersion(file, text) {
  const value = JSON.parse(text);
  delete value.version;
  if (file === 'package-lock.json' && value.packages?.['']) delete value.packages[''].version;
  return JSON.stringify(value);
}

/** Native files must equal the baseline text with only its version lines set to the package version. */
export function versionOnlyChange(file, before, after, version) {
  if (before === null || after === null) return false;
  if (Object.hasOwn(NATIVE_VERSION_LINES, file)) {
    return /^\d+\.\d+\.\d+$/u.test(version ?? '')
      && before.replace(NATIVE_VERSION_LINES[file], (_, head, tail) => `${head}${version}${tail}`) === after;
  }
  try {
    return withoutVersion(file, before) === withoutVersion(file, after);
  } catch {
    return false;
  }
}

export function readQualityBaseline(intentText) {
  const baseline = JSON.parse(intentText).qualityBaseline;
  if (baseline === undefined) return null;
  if (!RUN_ID.test(String(baseline?.runId ?? '')) || !FULL_SHA.test(baseline?.sha ?? '')) {
    throw new Error('release intent qualityBaseline must name a run ID and a full commit SHA');
  }
  return { runId: String(baseline.runId), sha: baseline.sha };
}

export function evaluateBaselineEvidence({ evidence, baseline, repository }) {
  const { run } = evidence;
  const source = REUSABLE_QUALITY_SOURCES.find(item => item.path === run?.path);
  if (!source) return 'baseline run is not a hosted QA full chain workflow';
  if (run.repository?.full_name !== repository) return 'baseline run belongs to another repository';
  if (run.head_sha !== baseline.sha) return 'baseline run tested a different commit';
  const verdict = consumeChainVerdict({ ...evidence, targetSha: baseline.sha });
  if (verdict.verdict !== 'passed' || verdict.kind !== 'full' || verdict.accepted_sha !== baseline.sha) {
    return 'baseline run has no passing full chain verdict for that commit';
  }
  if (!source.lanes.includes(verdict.lane)) return 'baseline verdict lane is not reusable';
  return null;
}

/** Decide whether the release candidate may reuse a passed QA full chain. */
export function decideQualityReuse({ baseline, isAncestor, changes, readAt, evidence, repository }) {
  const no = reason => ({ reuse: false, reason, localizationChanged: false });
  if (!baseline) return no('release intent names no quality baseline');
  if (!isAncestor) return no('quality baseline is not an ancestor of the release candidate');
  let localizationChanged = false;
  const blocked = [];
  const version = changes.some(({ file }) => Object.hasOwn(NATIVE_VERSION_LINES, file))
    ? JSON.parse(readAt('target', 'package.json') ?? '{}').version : undefined;
  for (const { status, file } of changes) {
    const kind = classifyReleasePath(file);
    if (kind === 'localization') localizationChanged = true;
    else if (kind === 'version') {
      if (status !== 'M' || !versionOnlyChange(file, readAt('base', file), readAt('target', file), version)) blocked.push(file);
    } else if (kind !== 'release') blocked.push(file);
  }
  if (blocked.length) {
    return no(`candidate changes more than release content: ${blocked.slice(0, 5).join(', ')}${blocked.length > 5 ? ', …' : ''}`);
  }
  const found = evidence();
  const evidenceProblem = evaluateBaselineEvidence({ evidence: found, baseline, repository });
  if (evidenceProblem) return no(evidenceProblem);
  const reused = fullChainStages(RELEASE_LANE).filter(stage => !RELEASE_OWN_STAGES.includes(stage));
  return {
    reuse: true, localizationChanged, stages: [...RELEASE_OWN_STAGES],
    record: { source: QA_BASELINE_REUSE, run_id: baseline.runId, run_attempt: found.run.run_attempt, sha: baseline.sha,
      changed_files: changes.map(({ file }) => file), stages: Object.fromEntries(reused.map(stage => [stage, baseline.sha])) },
    reason: `reuses QA run ${baseline.runId} at ${baseline.sha}; reruns ${RELEASE_OWN_STAGES.join(', ')}`
  };
}

/**
 * Picks the previous full release chain: the newest completed push or full dispatch of the
 * release workflow on the release branch that started before this run and tested another commit.
 */
export function selectPreviousReleaseRun(runs, { currentRunId, targetSha }) {
  return runs
    .filter(run => run.path === RELEASE_WORKFLOW && run.head_branch === 'release' && run.status === 'completed'
      && String(run.display_title ?? '').startsWith(FULL_RELEASE_TITLE)
      && Number(run.id) < Number(currentRunId) && run.head_sha !== targetSha)
    .sort((left, right) => Number(right.id) - Number(left.id))[0] ?? null;
}

/**
 * Decides whether a failed release chain can be repaired by rerunning only its unpassed stages.
 * The previous release run must hold a trusted full release-lane verdict that failed, and every
 * commit a passed stage was accepted at must differ from the candidate only in test files.
 */
export function decideTestRepair({ evidence, repository, targetSha, isAncestor, changedFiles }) {
  const no = reason => ({ repair: false, reason });
  const { run } = evidence;
  if (!run) return no('no previous full release run');
  if (run.path !== RELEASE_WORKFLOW || run.head_branch !== 'release') return no('previous run is not a release chain');
  if (run.repository?.full_name !== repository) return no('previous release run belongs to another repository');
  const baseSha = run.head_sha;
  if (!FULL_SHA.test(baseSha ?? '')) return no('previous release run has no exact commit');
  const verdict = consumeChainVerdict({ ...evidence, targetSha: baseSha });
  if (verdict.kind !== 'full' || verdict.lane !== RELEASE_LANE) {
    return no(`previous release run ${run.id} has no trusted full release verdict`);
  }
  if (verdict.verdict !== 'failed') return no(`previous release run ${run.id} verdict is ${verdict.verdict}, not a failed chain`);
  const reusedFrom = verdict.reused?.stages ?? {};
  const stages = {};
  for (const stage of fullChainStages(RELEASE_LANE)) {
    if (verdict.stages[stage] !== 'success') continue;
    const sha = verdict.stage_shas[stage];
    if (sha === (reusedFrom[stage] ?? baseSha)) stages[stage] = sha;
  }
  if (!Object.keys(stages).length) return no(`previous release run ${run.id} passed no stage to reuse`);
  const origins = [...new Set([baseSha, ...Object.values(stages)])];
  for (const sha of origins) {
    if (!isAncestor(sha, targetSha)) return no(`reused commit ${sha} is not an ancestor of the release candidate`);
    const product = changedFiles(sha, targetSha).filter(file => !isTestOnlyFile(file));
    if (product.length) {
      return no(`candidate changes more than tests since ${sha.slice(0, 9)}: ${product.slice(0, 5).join(', ')}${product.length > 5 ? ', …' : ''}`);
    }
  }
  const changed = changedFiles(baseSha, targetSha);
  if (!changed.length) return no('candidate does not change the previous release run');
  const rerun = fullChainStages(RELEASE_LANE).filter(stage => !(stage in stages));
  return {
    repair: true,
    stages: rerun,
    reuse: { run_id: String(run.id), run_attempt: run.run_attempt, sha: baseSha, changed_files: changed, stages },
    reason: `test repair of release run ${run.id} at ${baseSha}: reruns ${rerun.join(', ')}; reuses ${Object.keys(stages).join(', ')}`
  };
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

function readAtRevision(cwd, revision, file) {
  try {
    return git(cwd, 'show', `${revision}:${file}`);
  } catch {
    return null;
  }
}

function ghApi(endpoint) {
  return execFileSync('gh', ['api', endpoint], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

export function listReleaseRuns({ repository, api = ghApi }) {
  const query = 'branch=release&status=completed&per_page=30';
  return JSON.parse(api(`repos/${repository}/actions/workflows/t7-release.yml/runs?${query}`)).workflow_runs ?? [];
}

/** Test-repair path: only when the release intent baseline did not already cover the candidate. */
export function runReleaseTestRepair({ cwd = process.cwd(), env = process.env, readEvidence = readChainEvidence,
  listRuns = listReleaseRuns } = {}) {
  const targetSha = env.TARGET_SHA ?? '';
  if (!FULL_SHA.test(targetSha)) throw new Error('TARGET_SHA must be a full commit SHA');
  const repository = env.GITHUB_REPOSITORY;
  const previous = selectPreviousReleaseRun(listRuns({ repository }), { currentRunId: env.GITHUB_RUN_ID, targetSha });
  if (!previous) return { repair: false, reason: 'no previous full release run' };
  return decideTestRepair({
    evidence: readEvidence({ repository, runId: previous.id }), repository, targetSha,
    isAncestor: (ancestor, descendant) => {
      try {
        git(cwd, 'merge-base', '--is-ancestor', ancestor, descendant);
        return true;
      } catch {
        return false;
      }
    },
    changedFiles: (from, to) => git(cwd, 'diff', '--name-only', '--no-renames', from, to).split('\n').filter(Boolean)
  });
}

export function runReleaseQualityReuse({ cwd = process.cwd(), env = process.env, readEvidence = readChainEvidence } = {}) {
  const targetSha = env.TARGET_SHA ?? '';
  if (!FULL_SHA.test(targetSha)) throw new Error('TARGET_SHA must be a full commit SHA');
  const baseline = readQualityBaseline(git(cwd, 'show', `${targetSha}:${INTENT_PATH}`));
  if (!baseline) return decideQualityReuse({ baseline });
  let isAncestor = false;
  try {
    git(cwd, 'merge-base', '--is-ancestor', baseline.sha, targetSha);
    isAncestor = true;
  } catch { /* not an ancestor or unknown commit */ }
  const changes = isAncestor
    ? git(cwd, 'diff', '--name-status', '--no-renames', baseline.sha, targetSha).split('\n').filter(Boolean)
      .map(line => { const [status, file] = line.split('\t'); return { status, file }; })
    : [];
  return decideQualityReuse({
    baseline, isAncestor, changes, repository: env.GITHUB_REPOSITORY,
    readAt: (side, file) => readAtRevision(cwd, side === 'base' ? baseline.sha : targetSha, file),
    evidence: () => readEvidence({ repository: env.GITHUB_REPOSITORY, runId: baseline.runId })
  });
}

function summaryLines(decision, repair) {
  if (decision.reuse) return [`Reused QA baseline: ${decision.reason}`];
  if (!repair.repair) return [`Full chain required: ${decision.reason}`, `Test repair not used: ${repair.reason}`];
  return [
    `Test repair: ${repair.reason}`, '',
    `- Previous release run: ${repair.reuse.run_id} (attempt ${repair.reuse.run_attempt}) at \`${repair.reuse.sha}\``,
    `- Changed since then (test files only): ${repair.reuse.changed_files.map(file => `\`${file}\``).join(', ')}`,
    `- Rerun stages: ${repair.stages.join(', ')}`,
    ...Object.entries(repair.reuse.stages).map(([stage, sha]) => `- Reused \`${stage}\` accepted at \`${sha}\``)
  ];
}

function main() {
  let decision;
  try {
    decision = runReleaseQualityReuse();
  } catch (error) {
    // Never block a release on the shortcut itself; the full chain stays the fallback.
    decision = { reuse: false, reason: `reuse check failed: ${error.message}`, localizationChanged: false };
  }
  let repair = { repair: false, reason: 'QA baseline reuse applies' };
  if (!decision.reuse) {
    try {
      repair = runReleaseTestRepair();
    } catch (error) {
      repair = { repair: false, reason: `test repair check failed: ${error.message}` };
    }
  }
  const lines = [`reuse=${decision.reuse}`, `localization_changed=${decision.localizationChanged}`,
    `reuse_stages=${decision.reuse ? decision.stages.join(',') : ''}`,
    `reuse_record=${decision.reuse ? JSON.stringify(decision.record) : ''}`, `reason=${decision.reason.replaceAll('\n', ' ')}`,
    `repair=${repair.repair}`, `repair_stages=${repair.repair ? repair.stages.join(',') : ''}`,
    `repair_reuse=${repair.repair ? JSON.stringify(repair.reuse) : ''}`,
    `repair_reason=${repair.reason.replaceAll('\n', ' ')}`];
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Release quality reuse\n\n${summaryLines(decision, repair).join('\n')}\n`);
  }
  console.log(`[release-quality-reuse] ${decision.reuse ? 'reuse' : repair.repair ? 'test repair' : 'full chain'}: ${
    decision.reuse ? decision.reason : repair.reason}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
