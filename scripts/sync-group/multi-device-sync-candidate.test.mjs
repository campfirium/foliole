import { execFileSync } from 'node:child_process';

import { expect, it } from 'vitest';

/* global process */

import { currentAcceptanceCandidate } from './multi-device-sync-candidate.mjs';

// A hosted checkout sits on a detached commit, which has no branch for the candidate to bind to.
const branch = execFileSync('git', ['branch', '--show-current'], { cwd: process.cwd(), encoding: 'utf8' }).trim();

it.skipIf(!branch)('binds the whole committed source tree without manual controller or predicate digests', () => {
  const candidate = currentAcceptanceCandidate(process.cwd(), 'diagnostic', `refs/heads/${branch}`);
  expect(candidate.revision).toMatch(/^[0-9a-f]{40}$/u);
  expect(candidate.treeDigest).toMatch(/^[0-9a-f]{40}$/u);
  expect(candidate).not.toHaveProperty('controllerDigest');
  expect(candidate).not.toHaveProperty('scenarioDigest');
  expect(candidate).not.toHaveProperty('criteriaDigest');
});
