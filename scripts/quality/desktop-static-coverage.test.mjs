// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { CHAIN_STAGES, createChainVerdict, RELEASE_LANE } from './chain-verdict.mjs';
import { consumeChainVerdict } from './chain-verdict-read.mjs';

const targetSha = 'a'.repeat(40);
const source = `42:1:${targetSha}`;
const workflow = name => parse(fs.readFileSync(`.github/workflows/${name}.yml`, 'utf8')).jobs;
const desktop = workflow('hosted-quality-desktop-static')['desktop-static'];
const chain = workflow('t6-hosted-quality')['t5-desktop-static'];
const needsFor = () => Object.fromEntries(CHAIN_STAGES.map(stage => [stage, {
  result: 'success', outputs: { accepted_sha: targetSha }
}]));
function create(needs, selection = 'all') {
  return createChainVerdict({ needs, selection, targetSha, runId: '42', runAttempt: 2, lane: RELEASE_LANE });
}
function consume(receipt) {
  return consumeChainVerdict({
    run: { id: 42, run_attempt: 2, status: 'completed', conclusion: 'success' },
    artifact: { workflow_run: { id: 42 }, name: 'chain-verdict-42-2' }, targetSha, receipt
  });
}

it('keeps full standalone and replay checks and limits sharing to same-target full releases', () => {
  expect(chain.needs).toContain('t5-static');
  expect(chain.with.common_source).toContain("inputs.execution_lane == 'release-t7' && inputs.stages == 'all'");
  expect(chain.if).toContain("needs.t5-static.result == 'success'");
  expect(chain.if).toContain('needs.t5-static.outputs.accepted_sha == inputs.target_sha');
  expect(workflow('hosted-quality-core')['desktop-static'].with.common_source).toBeUndefined();
  for (const command of ['hosted-npm-ci', 'electron/install.js', 'quality-gate-target.sh desktop-static']) {
    expect(desktop.steps.find(step => step.run?.includes(command)).if).toBe("${{ inputs.common_source == '' }}");
  }
  expect(create(needsFor(), 't5-desktop-static')).toMatchObject({ kind: 'replay', verdict: 'passed' });
});

it('checks the candidate without installing dependencies and blocks invalid skips or source references', () => {
  const step = desktop.steps.find(item => item.run?.includes('quality-skip-lint.mjs'));
  expect(step?.if).toBe("${{ inputs.common_source != '' }}");
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-static-'));
  const run = common => spawnSync('bash', ['-eo', 'pipefail', '-c', step.run], {
    cwd, encoding: 'utf8', env: { ...process.env, TARGET_SHA: targetSha, COMMON_SOURCE: common,
      GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '2', GITHUB_OUTPUT: path.join(cwd, 'output') }
  });
  try {
    fs.mkdirSync(path.join(cwd, 'scripts/quality'), { recursive: true });
    const script = 'scripts/quality/quality-skip-lint.mjs';
    fs.copyFileSync(script, path.join(cwd, script));
    fs.writeFileSync(path.join(cwd, 'example.test.ts'), "it.skip('invalid', () => {});\n");
    const failed = run(source);
    expect(failed.status).not.toBe(0);
    expect(failed.stdout).toContain('requires adjacent SKIP');
    expect(fs.existsSync(path.join(cwd, 'output'))).toBe(false);
    fs.writeFileSync(path.join(cwd, 'example.test.ts'), "it('valid', () => {});\n");
    for (const invalid of [`43:1:${targetSha}`, `42:3:${targetSha}`, '42:1:wrong']) {
      expect(run(invalid).status).not.toBe(0);
    }
    expect(run(source).status).toBe(0);
    expect(fs.readFileSync(path.join(cwd, 'output'), 'utf8')).toContain(`covered_by=${source}`);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

it('links the actual common attempt even when only admission reruns and rejects altered links', () => {
  const needs = needsFor();
  needs['t5-static'].outputs.source = source;
  needs['t5-desktop-static'].outputs.covered_by = source;
  const receipt = create(needs);
  expect(consume(receipt).desktop_static).toMatchObject({
    stage: 't5-static', run_id: '42', run_attempt: 1, accepted_sha: targetSha,
    checks: expect.arrayContaining(['lint:full', 'typecheck:desktop'])
  });
  for (const change of [{ run_id: '99' }, { run_attempt: 3 }, { accepted_sha: 'wrong' }, { checks: [] }]) {
    expect(consume({ ...receipt, desktop_static: { ...receipt.desktop_static, ...change } }).verdict).toBe('incomplete');
  }
  expect(consume(create(needsFor())).accepted_sha).toBe(targetSha);
  expect(create(needs, 't5-static,t5-desktop-static').verdict).not.toBe('passed');
});

it.each(['failure', 'skipped', 'cancelled', 'wrong sha', 'different attempt', 'missing reference'])(
  'does not give test repair a passing desktop stage with %s', problem => {
    const needs = needsFor();
    const common = needs['t5-static'];
    common.outputs.source = source;
    if (problem !== 'missing reference') needs['t5-desktop-static'].outputs.covered_by = source;
    if (problem === 'wrong sha') common.outputs.accepted_sha = 'b'.repeat(40);
    if (problem === 'different attempt') common.outputs.source = `42:2:${targetSha}`;
    if (['failure', 'skipped', 'cancelled'].includes(problem)) common.result = problem;
    const receipt = create(needs);
    expect(receipt.stages['t5-desktop-static']).not.toBe('success');
    expect(receipt.accepted_sha).toBeUndefined();
  });

it('requires a linked execution for both the release baseline and the uploaded verdict', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'release-static-'));
  const needs = needsFor();
  const output = path.join(cwd, 'output');
  const env = { ...process.env, GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '2', TARGET_SHA: targetSha,
    GITHUB_OUTPUT: output, CHAIN_STAGES: 'all', CHAIN_LANE: RELEASE_LANE, CHAIN_REUSE: '' };
  const command = name => spawnSync(process.execPath, [path.resolve('scripts/quality/chain-verdict.mjs'), name],
    { cwd, env: { ...env, CHAIN_NEEDS: JSON.stringify(needs) } });
  try {
    const common = workflow('hosted-quality-static')['static-quality'].steps.find(step => step.id === 'source');
    expect(spawnSync('bash', ['-c', common.run], { cwd, env: { ...env, GITHUB_RUN_ATTEMPT: '1' } }).status).toBe(0);
    expect(fs.readFileSync(output, 'utf8').trim()).toBe(`source=${source}`);
    for (const linked of [false, true]) {
      if (linked) {
        needs['t5-static'].outputs.source = source;
        needs['t5-desktop-static'].outputs.covered_by = source;
      }
      expect(command('baseline').status).toBe(linked ? 0 : 1);
      expect(command('write').status).toBe(0);
      const receipt = JSON.parse(fs.readFileSync(path.join(cwd, 'chain-verdict.json'), 'utf8'));
      expect(receipt.verdict).toBe(linked ? 'passed' : 'failed');
      if (linked) expect(consume(receipt).accepted_sha).toBe(targetSha);
    }
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
