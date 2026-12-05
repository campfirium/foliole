import { parse } from 'yaml';

import { createCheck } from './release-doctor-core.mjs';

export const RELEASE_WORKFLOW_PATH = '.github/workflows/t7-release.yml';
export const RELEASE_CONTEXT_PATH = '.github/workflows/release-context.yml';

const CONTEXT_USES = './.github/workflows/release-context.yml';

function parseWorkflow(source) {
  try {
    return parse(source) ?? {};
  } catch {
    return {};
  }
}

function includesAll(source, fragments) {
  return fragments.every((fragment) => source.includes(fragment));
}

function delegatesIdentity(workflowSource) {
  const job = parseWorkflow(workflowSource).jobs?.release_context;
  return job?.uses === CONTEXT_USES &&
    job.with?.requested_sha === '${{ inputs.target_sha }}' &&
    job.with?.requested_version === '${{ inputs.target_version }}';
}

function exportsIntentDigest(contextSource) {
  const context = parseWorkflow(contextSource);
  return context.on?.workflow_call?.outputs?.release_intent_digest?.value ===
      '${{ jobs.resolve.outputs.release_intent_digest }}' &&
    context.jobs?.resolve?.outputs?.release_intent_digest ===
      '${{ steps.identity.outputs.release_intent_digest }}';
}

export function checkReleaseWorkflow(workflowSource, contextSource, version) {
  const entry = includesAll(workflowSource, [
    '- release',
    'workflow_dispatch:',
    'release_intent_digest: ${{ needs.release_context.outputs.release_intent_digest }}'
  ]) && delegatesIdentity(workflowSource);
  const context = includesAll(contextSource, [
    'FOLIOLE_RELEASE_REF_NAME: ${{ github.ref_name }}',
    'FOLIOLE_RELEASE_REQUIRE_PUBLICATION_MODE',
    'node scripts/release-target-contract.mjs',
    'test "$GITHUB_REF" = "refs/heads/release"',
    'test "$REQUESTED_SHA" = "$GITHUB_SHA"',
    'test "$remote_sha" = "$REQUESTED_SHA"',
    'test "$REQUESTED_VERSION" = "$(node -p'
  ]) && exportsIntentDigest(contextSource);
  const passed = entry && context;
  return createCheck(
    passed ? 'PASS' : 'FAIL',
    'T7 release identity',
    passed
      ? `exact release freezes version ${version}, platform intent, and repaired-HEAD stage identity.`
      : 'T7 must bind every full or narrow run to the exact current release HEAD, version, and intent.'
  );
}
