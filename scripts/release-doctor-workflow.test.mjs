// @vitest-environment node

import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import { collectReleaseDoctorChecks } from './release-doctor.mjs';
import {
  RELEASE_CONTEXT_PATH, RELEASE_WORKFLOW_PATH, checkReleaseWorkflow
} from './release-doctor-workflow.mjs';
import { commandRunner, createFixture, findCheck } from './release-doctor.test-support.mjs';

const workflow = await readFile(RELEASE_WORKFLOW_PATH, 'utf8');
const context = await readFile(RELEASE_CONTEXT_PATH, 'utf8');

function without(source, fragment) {
  expect(source).toContain(fragment);
  return source.replace(fragment, 'removed');
}

describe('T7 release identity', () => {
  it('accepts identity guards held by the reusable release context workflow', () => {
    expect(checkReleaseWorkflow(workflow, context, '0.9.0').status).toBe('PASS');
  });

  it.each([
    'uses: ./.github/workflows/release-context.yml',
    'requested_sha: ${{ inputs.target_sha }}',
    'requested_version: ${{ inputs.target_version }}',
    'release_intent_digest: ${{ needs.release_context.outputs.release_intent_digest }}'
  ])('rejects a release workflow without %s', (fragment) => {
    expect(checkReleaseWorkflow(without(workflow, fragment), context, '0.9.0').status).toBe('FAIL');
  });

  it.each([
    'FOLIOLE_RELEASE_REF_NAME: ${{ github.ref_name }}',
    'FOLIOLE_RELEASE_REQUIRE_PUBLICATION_MODE',
    'node scripts/release-target-contract.mjs',
    'test "$GITHUB_REF" = "refs/heads/release"',
    'test "$REQUESTED_SHA" = "$GITHUB_SHA"',
    'test "$remote_sha" = "$REQUESTED_SHA"',
    'test "$REQUESTED_VERSION" = "$(node -p',
    'value: ${{ jobs.resolve.outputs.release_intent_digest }}',
    'release_intent_digest: ${{ steps.identity.outputs.release_intent_digest }}'
  ])('rejects a release context workflow without %s', (fragment) => {
    expect(checkReleaseWorkflow(workflow, without(context, fragment), '0.9.0').status).toBe('FAIL');
  });

  it('reports a missing release context workflow as a failed check', async () => {
    const { rootDir } = await createFixture({ releaseContextWorkflow: null });
    const result = await collectReleaseDoctorChecks({ commandRunner: commandRunner(), rootDir });

    expect(findCheck(result, 'T7 release identity').status).toBe('FAIL');
  });
});
