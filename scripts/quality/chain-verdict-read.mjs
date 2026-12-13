import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { CHAIN_STAGES, desktopStaticReference, fullChainStages, RELEASE_LANE, stagesVerdict, validateChainReuse } from './chain-verdict.mjs';

function validDesktopReference(receipt) {
  if (receipt.desktop_static === undefined) return true; // Historical independent runs.
  const attempt = receipt.desktop_static?.run_attempt;
  return receipt.kind === 'full' && receipt.lane === RELEASE_LANE && !receipt.reused
    && Number.isSafeInteger(attempt) && attempt > 0 && attempt <= receipt.run_attempt
    && ['t5-static', 't5-desktop-static'].every(stage =>
      receipt.stages[stage] === 'success' && receipt.stage_shas?.[stage] === receipt.target_sha)
    && isDeepStrictEqual(receipt.desktop_static, desktopStaticReference(receipt.run_id, attempt, receipt.target_sha));
}

export function consumeChainVerdict({ run, artifact, receipt, targetSha }) {
  const incomplete = { verdict: 'incomplete' };
  if (!run || !artifact || !receipt || run.status !== 'completed' || artifact.expired) return incomplete;
  if (String(artifact.workflow_run?.id) !== String(run.id)
    || String(receipt.run_id) !== String(run.id)
    || receipt.run_attempt !== run.run_attempt
    || artifact.name !== `chain-verdict-${run.id}-${run.run_attempt}`
    || receipt.target_sha !== targetSha) return incomplete;
  if (run.conclusion === 'cancelled' || run.conclusion === 'timed_out') return incomplete;
  if (!['success', 'failure'].includes(run.conclusion)) return incomplete;
  if (!['full', 'replay'].includes(receipt.kind)) return incomplete;
  const stages = Object.keys(receipt.stages ?? {});
  if (!stages.length || stages.some(stage => !CHAIN_STAGES.includes(stage))) return incomplete;
  if (receipt.kind === 'full' && fullChainStages(receipt.lane).some(stage => !stages.includes(stage))) return incomplete;
  if (!validDesktopReference(receipt)) return incomplete;
  if (receipt.preflight_failure !== undefined) {
    if (receipt.preflight_failure !== 'native-header-extraction' || receipt.kind !== 'full'
      || run.conclusion !== 'failure' || receipt.verdict !== 'failed' || receipt.accepted_sha || receipt.reused
      || !stages.every(stage => receipt.stages[stage] === 'skipped')) return incomplete;
    return receipt;
  }
  let reusedShas = {};
  if (receipt.reused !== undefined) {
    if (receipt.kind !== 'full') return incomplete;
    try {
      reusedShas = validateChainReuse(receipt.reused, { lane: receipt.lane, targetSha,
        rerunStages: stages.filter(stage => !(stage in receipt.reused.stages)) });
    } catch {
      return incomplete;
    }
  }
  const needs = Object.fromEntries(stages.map(stage => [stage, {
    result: receipt.stages[stage], outputs: { accepted_sha: receipt.stage_shas?.[stage] }
  }]));
  const verdict = stagesVerdict(stages, needs, targetSha, reusedShas);
  if (verdict !== receipt.verdict) return incomplete;
  if (verdict === 'passed' && run.conclusion !== 'success') return incomplete;
  if (verdict === 'passed' && receipt.kind === 'full' && receipt.accepted_sha !== targetSha) return incomplete;
  const trusted = { ...receipt };
  delete trusted.accepted_sha;
  if (verdict === 'passed' && receipt.kind === 'full' && receipt.accepted_sha === targetSha) {
    return { ...trusted, accepted_sha: targetSha };
  }
  return trusted;
}

function ghApi(endpoint, binary = false) {
  return execFileSync('gh', ['api', endpoint], {
    encoding: binary ? undefined : 'utf8', maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

export function readReceipt(archive, member = 'chain-verdict.json') {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'chain-verdict-'));
  try {
    const file = path.join(directory, 'receipt.zip');
    writeFileSync(file, archive);
    const json = execFileSync('unzip', ['-p', file, member], {
      encoding: 'utf8', maxBuffer: 1024 * 1024
    });
    return JSON.parse(json);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function readChainEvidence({ repository, runId, api = ghApi, decode = readReceipt }) {
  if (!/^[\w.-]+\/[\w.-]+$/u.test(repository) || !/^\d+$/u.test(String(runId))) {
    throw new Error('An explicit repository and run ID are required');
  }
  const base = `repos/${repository}/actions`;
  const readRun = () => JSON.parse(api(`${base}/runs/${runId}`));
  const run = readRun();
  if (run.status !== 'completed') return { run };
  const name = `chain-verdict-${run.id}-${run.run_attempt}`;
  const { artifacts } = JSON.parse(api(`${base}/runs/${runId}/artifacts?name=${name}&per_page=100`));
  const matches = artifacts.filter(artifact => artifact.name === name && !artifact.expired);
  if (matches.length !== 1) return { run };
  const artifact = matches[0];
  const receipt = decode(api(`${base}/artifacts/${artifact.id}/zip`, true));
  // A rerun may have started while the artifact was being downloaded.
  return { run: readRun(), artifact, receipt };
}

export function readChainVerdict({ targetSha, ...options }) {
  return consumeChainVerdict({ ...readChainEvidence(options), targetSha });
}
