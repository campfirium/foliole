import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

export const BASELINE_STAGES = [
  't5-static', 't5-desktop-static', 't5-dependency-hardening', 't5-windows-core',
  't5-shared', 't5-android-source', 't5-desktop-source', 't5-electron', 't5-tooling'
];
export const TAIL_STAGES = [
  't6-desktop-build', 't6-android-web-build', 't6-windows-acceptance',
  't6-linux-responsiveness', 't6-android-host', 't6-ios-contract',
  't6-ios-sync-group-content', 't6-ios-state-writeback', 't6-ios-sync-pack'
];
export const CHAIN_STAGES = [...BASELINE_STAGES, ...TAIL_STAGES];
// Dev full chains omit duplicated stages and host journeys verified as local acceptance;
// they remain selectable explicitly, and release chains still run them. iOS Simulator
// buckets count in dev full so every platform's result gates dev.
export const DEV_FULL_OMITTED_STAGES = ['t5-desktop-static', 't6-windows-acceptance'];
export const RELEASE_LANE = 'release-t7';
// What a QA baseline cannot vouch for: the omitted stages, and the responsiveness stage whose
// speed thresholds only warn in dev lanes. A release reusing a baseline always runs these itself.
export const RELEASE_OWN_STAGES = [...DEV_FULL_OMITTED_STAGES, 't6-linux-responsiveness'];
export const QA_BASELINE_REUSE = 'qa-baseline';

export function fullChainStages(lane) {
  if (!lane || lane === RELEASE_LANE) return [...CHAIN_STAGES];
  return CHAIN_STAGES.filter(stage => !DEV_FULL_OMITTED_STAGES.includes(stage));
}

export function requestedStages(input, lane) {
  if (input === 'all') return fullChainStages(lane);
  const stages = input.split(',').map(stage => stage.trim());
  if (!stages.length || stages.some(stage => !CHAIN_STAGES.includes(stage))) {
    throw new Error('Unknown or empty chain stage selection');
  }
  return [...new Set(stages)];
}

// A reused stage passed at its recorded ancestor SHA; every other stage must accept the target.
export function stagesVerdict(stages, needs, targetSha, reusedShas = {}) {
  const results = stages.map(stage => needs[stage]?.result);
  if (results.includes('failure')) return 'failed';
  if (results.some(result => result !== 'success')) return 'incomplete';
  return stages.every(stage => needs[stage]?.outputs?.accepted_sha === (reusedShas[stage] ?? targetSha))
    ? 'passed' : 'failed';
}

const FULL_SHA = /^[0-9a-f]{40}$/u;

/**
 * Validates a release reuse record. A test repair carries stages a failed release chain already
 * passed at an ancestor that differs from the target only in test files; a QA baseline record
 * carries stages a passed QA full chain accepted at an ancestor that differs only in release
 * content. Only the release lane may carry either, and the reused and rerun stages must partition
 * the full release chain.
 */
export function validateChainReuse(reuse, { lane, targetSha, rerunStages }) {
  if (lane !== RELEASE_LANE) throw new Error('Only the release lane may reuse stages');
  if (!/^\d+$/u.test(String(reuse?.run_id ?? '')) || !Number.isSafeInteger(reuse?.run_attempt)
    || !FULL_SHA.test(reuse?.sha ?? '') || reuse.sha === targetSha || !Array.isArray(reuse.changed_files)) {
    throw new Error('Reuse must name its source run, the attempt and the exact SHA');
  }
  if (reuse.source !== undefined && reuse.source !== QA_BASELINE_REUSE) throw new Error('Unknown reuse source');
  const reused = Object.entries(reuse.stages ?? {});
  if (!reused.length || reused.some(([stage, sha]) => !CHAIN_STAGES.includes(stage) || !FULL_SHA.test(sha) || sha === targetSha)) {
    throw new Error('Reused stages must be chain stages accepted at an exact ancestor SHA');
  }
  if (reuse.source === QA_BASELINE_REUSE
    && reused.some(([stage, sha]) => RELEASE_OWN_STAGES.includes(stage) || sha !== reuse.sha)) {
    throw new Error('A QA baseline covers only its own commit and never the stages a release must run itself');
  }
  if (rerunStages) {
    const full = fullChainStages(lane);
    const covered = [...rerunStages, ...reused.map(([stage]) => stage)];
    if (!rerunStages.length || new Set(covered).size !== covered.length || covered.length !== full.length
      || full.some(stage => !covered.includes(stage))) {
      throw new Error('Reused and rerun stages must partition the full release chain');
    }
  }
  return Object.fromEntries(reused);
}

function parseReuse(text) {
  return text ? JSON.parse(text) : null;
}

const COMMON_CHECKS = [
  'check:native-contracts', 'layer-dependency-boundary', 'check:settings-classification',
  'check:reading-typography', 'copy:guard', 'native-dialog:guard', 'repository-root-boundary',
  'lint:full', 'typecheck:desktop'
];

export function desktopStaticReference(runId, attempt, targetSha) {
  return {
    stage: 't5-static', run_id: String(runId), run_attempt: attempt, accepted_sha: targetSha,
    checks: [...COMMON_CHECKS], local_checks: ['quality-skip-lint']
  };
}

// A rerun of only the downstream jobs can depend on an earlier successful attempt.
function desktopEvidence({ selection, lane, needs, runId, runAttempt, targetSha, requireSource }) {
  const desktop = needs['t5-desktop-static'];
  const common = needs['t5-static'];
  const source = desktop?.outputs?.covered_by;
  const full = lane === RELEASE_LANE && selection === 'all';
  if (desktop?.result !== 'success') return { needs };
  const mustLink = full && (requireSource || common?.outputs?.source);
  if (!source && !mustLink) return { needs };
  const attempt = Number(String(source).split(':')[1]);
  if (full && common?.result === 'success' && common.outputs?.accepted_sha === targetSha
    && desktop.outputs?.accepted_sha === targetSha && source === common.outputs.source
    && Number.isSafeInteger(attempt) && attempt > 0 && attempt <= Number(runAttempt)
    && source === `${runId}:${attempt}:${targetSha}`) {
    return { needs, reference: desktopStaticReference(runId, attempt, targetSha) };
  }
  return { needs: { ...needs, 't5-desktop-static': { result: 'failure', outputs: {} } } };
}

export function createChainVerdict(options) {
  const { selection, targetSha, runId, runAttempt, lane, reuse = null } = options;
  const { needs, reference } = desktopEvidence(options);
  if (!FULL_SHA.test(targetSha)) throw new Error('Chain target must be an exact SHA');
  const rerun = requestedStages(selection, lane);
  let requested = rerun;
  let reusedShas = {};
  let merged = needs;
  if (reuse) {
    if (selection === 'all') throw new Error('A reusing chain reruns an explicit stage list');
    reusedShas = validateChainReuse(reuse, { lane, targetSha, rerunStages: rerun });
    requested = fullChainStages(lane);
    merged = { ...needs, ...Object.fromEntries(Object.entries(reusedShas).map(([stage, sha]) =>
      [stage, { result: 'success', outputs: { accepted_sha: sha } }])) };
  }
  const verdict = stagesVerdict(requested, merged, targetSha, reusedShas);
  const receipt = {
    run_id: String(runId), run_attempt: Number(runAttempt),
    kind: selection === 'all' || reuse ? 'full' : 'replay', target_sha: targetSha,
    ...(lane ? { lane } : {}),
    stages: Object.fromEntries(requested.map(stage => [stage, merged[stage]?.result ?? 'skipped'])),
    stage_shas: Object.fromEntries(requested.map(stage => [stage, merged[stage]?.outputs?.accepted_sha ?? ''])),
    ...(reuse ? { reused: reuse } : {}),
    ...(reference ? { desktop_static: reference } : {}),
    verdict
  };
  if (receipt.kind === 'full' && verdict === 'passed') receipt.accepted_sha = targetSha;
  return receipt;
}

// The npm override can hoist tar 8 over node-gyp's tar 7 streaming extractor.
function nativeHeaderConflict(env) {
  if (env.CHAIN_STAGES !== 'all' || env.GITHUB_WORKFLOW_SHA !== env.TARGET_SHA) return undefined;
  const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  for (const base of ['node_modules', 'node_modules/@electron/rebuild/node_modules']) {
    const tool = `${base}/node-gyp`;
    const requested = packages[tool]?.dependencies?.tar;
    if (!requested?.startsWith('^7.')) continue;
    const resolved = packages[`${tool}/node_modules/tar`] ?? packages[`${base}/tar`] ?? packages['node_modules/tar'];
    if (resolved?.version.startsWith('8.')) {
      return `${tool} requires tar ${requested} for header extraction but resolves tar ${resolved.version}`;
    }
  }
}

export function runChainCommand(command, env = process.env) {
  const selection = env.CHAIN_STAGES;
  const needs = JSON.parse(env.CHAIN_NEEDS ?? '{}');
  const lane = env.CHAIN_LANE || undefined;
  const reuse = parseReuse(env.CHAIN_REUSE);
  if (command === 'select') {
    const stages = requestedStages(selection, lane);
    if (!FULL_SHA.test(env.TARGET_SHA)) throw new Error('Chain target must be an exact SHA');
    if (reuse) {
      if (selection === 'all') throw new Error('A reusing chain reruns an explicit stage list');
      validateChainReuse(reuse, { lane, targetSha: env.TARGET_SHA, rerunStages: stages });
    }
    // Historical replays may use a different workflow checkout from the requested candidate.
    const conflict = nativeHeaderConflict(env);
    if (conflict) throw new Error(conflict);
    appendFileSync(env.GITHUB_OUTPUT, `stages=${JSON.stringify(stages)}\n`);
    return;
  }
  const options = { selection: command === 'baseline' ? 'all' : selection, targetSha: env.TARGET_SHA, needs,
    runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT, lane, reuse, requireSource: true };
  if (command === 'baseline') {
    const baseline = BASELINE_STAGES.filter(stage => fullChainStages(lane).includes(stage));
    if (stagesVerdict(baseline, desktopEvidence(options).needs, env.TARGET_SHA) !== 'passed') {
      throw new Error('Baseline did not accept the target SHA');
    }
    return;
  }
  if (command !== 'write') throw new Error('Unknown chain command');
  const receipt = createChainVerdict(options);
  const conflict = needs.context?.result === 'failure' && nativeHeaderConflict(env);
  if (conflict && Object.values(receipt.stages).every(result => result === 'skipped')) {
    receipt.preflight_failure = 'native-header-extraction';
    receipt.verdict = 'failed';
  }
  if (env.GITHUB_STEP_SUMMARY) {
    const failed = Object.keys(receipt.stages).filter(stage => receipt.stages[stage] === 'failure');
    const detail = receipt.preflight_failure ? 'node-gyp and tar are incompatible. No stages started.' : failed.join(', ');
    appendFileSync(env.GITHUB_STEP_SUMMARY, `## Quality (${receipt.kind}) — ${receipt.verdict}\n\n${detail}\n`);
  }
  writeFileSync('chain-verdict.json', `${JSON.stringify(receipt, null, 2)}\n`);
  appendFileSync(env.GITHUB_OUTPUT, `verdict=${receipt.verdict}\n`);
  if (receipt.accepted_sha) appendFileSync(env.GITHUB_OUTPUT, `accepted_sha=${receipt.accepted_sha}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runChainCommand(process.argv[2]);
}
