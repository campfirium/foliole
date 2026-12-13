// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { expect, it } from 'vitest';
import { consumeChainVerdict } from './chain-verdict-read.mjs';
import { BASELINE_STAGES, CHAIN_STAGES, createChainVerdict, requestedStages } from './chain-verdict.mjs';

const sha = 'a'.repeat(40);
const successful = () => Object.fromEntries(CHAIN_STAGES.map(stage => [stage, {
  result: 'success', outputs: { accepted_sha: sha }
}]));
const create = (needs, selection = 'all') => createChainVerdict({
  needs, selection, targetSha: sha, runId: '123', runAttempt: 2
});

it('accepts exactly the complete successful chain at one SHA', () => {
  expect(create(successful())).toMatchObject({ kind: 'full', verdict: 'passed', accepted_sha: sha });
  const replay = create(successful(), CHAIN_STAGES.join(','));
  expect(replay).toMatchObject({ kind: 'replay', verdict: 'passed' });
  expect(replay).not.toHaveProperty('accepted_sha');
});

it.each(CHAIN_STAGES)('rejects a mismatched successful SHA in %s', stage => {
  const needs = successful();
  needs[stage].outputs.accepted_sha = 'b'.repeat(40);
  expect(create(needs)).toMatchObject({ verdict: 'failed' });
  expect(create(needs)).not.toHaveProperty('accepted_sha');
});

it('records baseline failure even when the tail is skipped by its gate', () => {
  const needs = Object.fromEntries(BASELINE_STAGES.map(stage => [stage, successful()[stage]]));
  needs['t5-electron'].result = 'failure';
  const receipt = create(needs);
  expect(receipt.verdict).toBe('failed');
  expect(receipt.stages['t6-ios-contract']).toBe('skipped');
  expect(receipt).not.toHaveProperty('accepted_sha');
});

it.each(['cancelled', 'skipped', undefined])('marks an unfinished required stage %s incomplete', result => {
  const needs = successful();
  needs['t6-ios-contract'].result = result;
  expect(create(needs).verdict).toBe('incomplete');
});

it('rejects unknown and empty stage selections', () => {
  for (const input of ['', 't5-static,typo', 'all,t5-static']) {
    expect(() => requestedStages(input)).toThrow();
  }
});

it('writes a failed receipt before the workflow rejects its verdict', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'chain-write-test-'));
  try {
    const needs = successful();
    needs['t6-ios-contract'].outputs.accepted_sha = 'b'.repeat(40);
    const output = path.join(directory, 'output');
    const result = spawnSync(process.execPath, [path.resolve('scripts/quality/chain-verdict.mjs'), 'write'], {
      cwd: directory, encoding: 'utf8', env: { ...process.env, CHAIN_NEEDS: JSON.stringify(needs),
        CHAIN_STAGES: 'all', TARGET_SHA: sha, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: path.join(directory, 'summary'),
        GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '2' }
    });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(readFileSync(path.join(directory, 'chain-verdict.json'), 'utf8')))
      .toMatchObject({ verdict: 'failed' });
    expect(readFileSync(output, 'utf8')).toBe('verdict=failed\n');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it.each(['node_modules', 'node_modules/@electron/rebuild/node_modules'])(
  'stops before dispatch when %s/node-gyp expects the removed tar 7 extractor', base => {
    const root = path.resolve('.tmp/artifacts/T1001/native');
    mkdirSync(root, { recursive: true });
    const cwd = mkdtempSync(path.join(root, 'lock-'));
    const output = path.join(cwd, 'output');
    const select = packages => {
      writeFileSync(path.join(cwd, 'package-lock.json'), JSON.stringify({ packages }));
      return spawnSync(process.execPath, [path.resolve('scripts/quality/chain-verdict.mjs'), 'select'], {
        cwd, encoding: 'utf8', env: { ...process.env, GITHUB_WORKFLOW_SHA: sha, TARGET_SHA: sha,
          GITHUB_OUTPUT: output, CHAIN_STAGES: 'all', CHAIN_LANE: 'dev-t7' }
      });
    };
    try {
      const packages = { [`${base}/node-gyp`]: { dependencies: { tar: '^7.5.4' } },
        'node_modules/tar': { version: '8.1.3' } };
      const rejected = select(packages);
      expect(rejected.status).toBe(1);
      expect(rejected.stderr).toContain('node-gyp');
      const write = spawnSync(process.execPath, [path.resolve('scripts/quality/chain-verdict.mjs'), 'write'], {
        cwd, encoding: 'utf8', env: { ...process.env, GITHUB_WORKFLOW_SHA: sha, TARGET_SHA: sha,
          GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: path.join(cwd, 'summary'), GITHUB_RUN_ID: '3', GITHUB_RUN_ATTEMPT: '1',
          CHAIN_NEEDS: JSON.stringify({ context: { result: 'failure' } }), CHAIN_STAGES: 'all', CHAIN_LANE: 'dev-t7' }
      });
      expect(write.status, write.stderr).toBe(0);
      const receipt = JSON.parse(readFileSync(path.join(cwd, 'chain-verdict.json'), 'utf8'));
      const verdict = consumeChainVerdict({ receipt, targetSha: sha,
        run: { id: 3, run_attempt: 1, status: 'completed', conclusion: 'failure' },
        artifact: { name: 'chain-verdict-3-1', workflow_run: { id: 3 } } });
      expect(verdict.verdict).toBe('failed');
      expect(verdict.accepted_sha).toBeUndefined();
      expect(readFileSync(path.join(cwd, 'summary'), 'utf8')).toContain('node-gyp');
      packages[`${base}/node-gyp/node_modules/tar`] = { version: '7.5.7' };
      expect(select(packages).status).toBe(0);
      expect(readFileSync(output, 'utf8')).toContain('t5-electron');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
);
