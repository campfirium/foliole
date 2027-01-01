// @vitest-environment node

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { BASELINE_CHAIN_ADMISSION } from './mobile/mobile-candidate-provenance.mjs';
import { RELEASE_ACCEPTANCE_JOB } from './quality/release-quality-evidence.mjs';
import { RELEASE_METADATA_PATHS } from './release-tip-contract.mjs';

const source = fs.readFileSync('.github/workflows/t7-release.yml', 'utf8');
const assemblySource = fs.readFileSync('.github/workflows/release-assembly.yml', 'utf8');
const qualityRecheckSource = fs.readFileSync('.github/workflows/release-quality-recheck.yml', 'utf8');
const linuxResponsiveness = parse(fs.readFileSync(
  '.github/workflows/hosted-quality-linux-responsiveness.yml', 'utf8'));
const workflow = parse(source);
const contextSource = fs.readFileSync('.github/workflows/release-context.yml', 'utf8');
const releaseContext = parse(contextSource);
const assembly = parse(assemblySource);
const qualityRecheck = parse(qualityRecheckSource);
const qualityStages = [
  't5-static', 't5-desktop-static', 't5-dependency-hardening', 't5-windows-core',
  't5-shared', 't5-android-source', 't5-desktop-source', 't5-electron', 't5-tooling',
  't6-desktop-build', 't6-android-web-build', 't6-windows-acceptance',
  't6-linux-responsiveness', 't6-android-host',
  't6-ios-contract', 't6-ios-sync-group-content', 't6-ios-state-writeback',
  't6-ios-sync-pack'
];

describe('T7 release workflow contract', () => {
  it('owns exact release push and repaired-HEAD stage rechecks', () => {
    expect(workflow.name).toBe('Release');
    const dispatch = workflow.on.workflow_dispatch.inputs;
    expect(dispatch.stage.options).toEqual([
      ...qualityStages, 'release-candidate', 'macos', 'windows', 'linux', 'ios', 'assembly', 'full'
    ]);
    expect(dispatch.target_sha).toMatchObject({ required: true, type: 'string' });
    expect(dispatch.target_version).toMatchObject({ required: true, type: 'string' });
    expect(workflow.on.push.branches).toEqual(['release']);
    expect(workflow.on.push['paths-ignore']).toEqual([
      'releases/github/**', 'releases/notes/**', 'releases/update-manifest.json'
    ]);
    // A push the workflow ignores starts no new run, so assembly must accept exactly those paths on top.
    expect(workflow.on.push['paths-ignore']).toEqual(RELEASE_METADATA_PATHS);
    expect(workflow.concurrency).toEqual({
      group: 'quality-release',
      'cancel-in-progress': false,
      queue: 'max'
    });
    expect(contextSource).toContain('FOLIOLE_RELEASE_REF_NAME: ${{ github.ref_name }}');
    expect(contextSource).toContain('test "$GITHUB_REF" = "refs/heads/release"');
    expect(contextSource).toContain('test "$REQUESTED_SHA" = "$GITHUB_SHA"');
    expect(contextSource).toContain('test "$remote_sha" = "$REQUESTED_SHA"');
    expect(contextSource).toContain('test "$REQUESTED_VERSION" = "$(node -p');
    expect(contextSource).toContain('node scripts/release-target-contract.mjs >> "$GITHUB_OUTPUT"');
    expect(assemblySource).toContain('FOLIOLE_RELEASE_EXPECTED_INTENT_DIGEST');
    expect(`${contextSource}\n${assemblySource}`.match(/FOLIOLE_RELEASE_REQUIRE_PUBLICATION_MODE/gu))
      .toHaveLength(2);
    expect(contextSource).toContain('node scripts/desktop-update-release-policy.mjs');
    expect(fs.existsSync('.github/workflows/publish-release.yml')).toBe(false);
  });

  it('chains full T7 while routing every T5 and T6 bucket independently', () => {
    const jobs = workflow.jobs;
    expect(jobs.quality_bucket_recheck.uses)
      .toBe('./.github/workflows/release-quality-recheck.yml');
    expect(jobs.quality_bucket_recheck.if)
      .toBe("startsWith(inputs.stage, 't5-') || startsWith(inputs.stage, 't6-')");
    expect(qualityRecheck.jobs.chain.uses).toBe('./.github/workflows/t6-hosted-quality.yml');
    expect(qualityRecheck.jobs.chain.with.stages).toBe('${{ inputs.stage }}');
    expect(qualityRecheck.jobs.chain.with.execution_lane).toBe('release-t7-recheck');
    const linuxSteps = linuxResponsiveness.jobs['linux-responsiveness'].steps;
    expect(linuxSteps.some((step) => step.run?.includes('sync-pack-load-responsiveness.spec.ts')))
      .toBe(true);
    expect(linuxSteps.findIndex((step) => step.name === 'Verify SHA-bound responsiveness evidence'))
      .toBeLessThan(linuxSteps.findIndex((step) => step.name === 'Export accepted SHA'));
    expect(linuxResponsiveness.on.workflow_dispatch.inputs.target_sha.required).toBe(true);
    expect(linuxResponsiveness.on.workflow_dispatch.inputs.inject_block_ms.options)
      .toEqual(['0', '1200']);
    expect(jobs.preempt_dev_quality.permissions).toEqual({ actions: 'write' });
    expect(jobs.preempt_dev_quality.needs).toBeUndefined();
    expect(jobs.preempt_dev_quality.uses).toBe('./.github/workflows/release-preempt-dev.yml');
    const preemption = parse(fs.readFileSync('.github/workflows/release-preempt-dev.yml', 'utf8'));
    const preempt = preemption.jobs['cancel-dev-quality'].steps.map((step) => step.run ?? '').join('\n');
    for (const workflow of ['remote-quality.yml', 't7-hosted-quality.yml']) expect(preempt).toContain(workflow);
    expect(preempt).toContain('--branch dev');
    expect(preempt).toContain('gh run cancel');
    expect(jobs.t6_quality.uses).toBe('./.github/workflows/t6-hosted-quality.yml');
    expect(jobs.t6_quality.with.execution_lane).toBe('release-t7');
    expect(jobs.release_candidate.needs).toEqual(
      ['release_context', 'quality_reuse', 't6_quality', 'reuse_release_checks', 'reuse_localization']);
    expect(jobs.release_candidate.if).toContain("needs.t6_quality.result == 'success'");
    expect(jobs.release_candidate.with.target_sha).toContain('needs.t6_quality.outputs.accepted_sha');
    expect(jobs.release_candidate.with.target_sha).toContain('needs.release_context.outputs.target_sha');
    expect(jobs.macos_package.needs).toEqual(['release_context', 'quality_evidence', 'release_candidate']);
    expect(jobs.windows_package.needs).toEqual(['release_context', 'quality_evidence', 'release_candidate']);
    expect(jobs.linux_package.needs).toEqual(['release_context', 'quality_evidence', 'release_candidate']);
    for (const job of [jobs.ios_package, jobs.android_package]) {
      expect(job.needs).toEqual(['release_context', 'quality_evidence', 'release_candidate',
        'macos_package', 'windows_package', 'linux_package']);
    }
    for (const job of [jobs.macos_package, jobs.windows_package, jobs.linux_package]) {
      expect(job.with.target_sha).toContain('needs.release_candidate.outputs.accepted_sha');
      expect(job.with.target_sha).toContain('needs.release_context.outputs.target_sha');
    }
    expect(jobs.linux_package.with.attest_artifact).toBe(true);
    expect(jobs.macos_package.with.updater_baseline_version)
      .toBe('${{ needs.release_context.outputs.macos_updater_baseline_version }}');
    expect(jobs.windows_package.with.updater_baseline_version)
      .toBe('${{ needs.release_context.outputs.windows_updater_baseline_version }}');
    expect(releaseContext.jobs.resolve.outputs.release_scope)
      .toBe('${{ steps.identity.outputs.release_scope }}');
    expect(releaseContext.jobs.resolve.outputs.release_intent_digest)
      .toBe('${{ steps.identity.outputs.release_intent_digest }}');
    expect(releaseContext.jobs.resolve.outputs.release_make_latest)
      .toBe('${{ steps.identity.outputs.release_make_latest }}');
    expect(jobs.assemble_draft.needs)
      .toEqual(['release_context', 'macos_package', 'windows_package', 'linux_package', 'ios_package', 'android_package']);
    expect(jobs.assemble_draft.uses).toBe('./.github/workflows/release-assembly.yml');
    expect(jobs.assemble_draft.with.target_sha)
      .toBe('${{ needs.release_context.outputs.target_sha }}');
  });

  it('reuses a passed QA full chain only through the guarded release path', () => {
    const jobs = workflow.jobs;
    const reuse = jobs.quality_reuse;
    expect(reuse.needs).toBe('release_context');
    expect(reuse.if).toBe("github.event_name == 'push' || inputs.stage == 'full'");
    expect(reuse.permissions).toEqual({ actions: 'read', contents: 'read' });
    expect(reuse.steps.find(step => step.uses?.startsWith('actions/checkout@11d5960a326750d5838078e36cf38b85af677262')).with['fetch-depth']).toBe(0);
    const decide = reuse.steps.find(step => step.id === 'decide');
    expect(decide.run).toBe('node scripts/quality/release-quality-reuse.mjs');
    const scan = reuse.steps.find(step => step.run === 'node scripts/quality/quality-skip-lint.mjs');
    expect(scan?.if).toBe("${{ steps.decide.outputs.reuse == 'true' }}");
    expect(scan['continue-on-error']).toBeFalsy();
    expect(reuse.steps.indexOf(scan)).toBeGreaterThan(reuse.steps.indexOf(decide));
    expect(jobs.release_candidate.if).toContain("needs.quality_reuse.result == 'success' && needs.quality_reuse.outputs.reuse");
    expect(decide.env.TARGET_SHA).toBe('${{ needs.release_context.outputs.target_sha }}');
    // The full chain is the fallback for every outcome except an explicit reuse decision.
    expect(jobs.t6_quality.needs).toEqual(['release_context', 'quality_reuse']);
    expect(jobs.t6_quality.if).toContain('!cancelled()');
    expect(jobs.t6_quality.if).toContain("needs.quality_reuse.outputs.reuse != 'true'");
    // A reuse job that fails before deciding (checkout, setup) still falls back to the full chain;
    // a failed skip scan after a reuse decision is blocked by release_candidate instead.
    expect(jobs.t6_quality.if).not.toContain('needs.quality_reuse.result');
    // A test repair narrows the same release-lane chain to the unpassed stages and hands the
    // reused stages to its verdict; any other decision runs every stage.
    expect(jobs.t6_quality.with.stages).toBe(
      "${{ needs.quality_reuse.outputs.repair == 'true' && needs.quality_reuse.outputs.repair_stages || 'all' }}");
    expect(jobs.t6_quality.with.reuse).toBe(
      "${{ needs.quality_reuse.outputs.repair == 'true' && needs.quality_reuse.outputs.repair_reuse || '' }}");
    expect(reuse.outputs).toMatchObject({ repair: '${{ steps.decide.outputs.repair }}',
      repair_reuse: '${{ steps.decide.outputs.repair_reuse }}', repair_stages: '${{ steps.decide.outputs.repair_stages }}' });
    const chain = parse(fs.readFileSync('.github/workflows/t6-hosted-quality.yml', 'utf8'));
    expect(chain.on.workflow_call.inputs.reuse.default).toBe('');
    expect(chain.jobs.context.steps.find(step => step.id === 'select').env.CHAIN_REUSE).toBe('${{ inputs.reuse }}');
    expect(chain.jobs['quality-admission'].with.reuse).toBe('${{ inputs.reuse }}');
    const verdict = parse(fs.readFileSync('.github/workflows/hosted-quality-chain-verdict.yml', 'utf8'));
    expect(verdict.jobs.verdict.steps.find(step => step.id === 'verdict').env.CHAIN_REUSE).toBe('${{ inputs.reuse }}');
    // The release lane runs what the QA baseline cannot vouch for and writes one full verdict over both.
    const checks = jobs.reuse_release_checks;
    expect(`${checks.name} / quality-admission / verdict`).toBe(BASELINE_CHAIN_ADMISSION);
    expect(checks.uses).toBe('./.github/workflows/t6-hosted-quality.yml');
    expect(checks.with.execution_lane).toBe('release-t7');
    expect(checks.with.stages).toBe('${{ needs.quality_reuse.outputs.reuse_stages }}');
    expect(checks.with.reuse).toBe('${{ needs.quality_reuse.outputs.reuse_record }}');
    expect(reuse.outputs).toMatchObject({ reuse_record: '${{ steps.decide.outputs.reuse_record }}',
      reuse_stages: '${{ steps.decide.outputs.reuse_stages }}' });
    expect(checks.with.target_sha).toBe('${{ needs.release_context.outputs.target_sha }}');
    expect(checks.if).toContain("needs.quality_reuse.outputs.reuse == 'true'");
    const localization = jobs.reuse_localization;
    expect(localization.if).toContain("needs.quality_reuse.outputs.localization_changed == 'true'");
    expect(localization.steps.at(-1).run).toBe('node scripts/localization/check-locales.mjs');
    const candidate = jobs.release_candidate.if;
    expect(candidate).toContain("needs.quality_reuse.outputs.reuse == 'true' && needs.reuse_release_checks.result == 'success'");
    expect(candidate).toContain("needs.reuse_localization.result == 'success'");
    expect(candidate).toContain("needs.quality_reuse.outputs.localization_changed != 'true' && needs.reuse_localization.result == 'skipped'");
    expect(jobs.release_candidate.with.target_sha).toContain('needs.reuse_release_checks.outputs.accepted_sha');
    expect(jobs.timing_summary.needs).toEqual(expect.arrayContaining(
      ['quality_reuse', 'reuse_release_checks', 'reuse_localization']));
  });

  it('checks earlier quality evidence for the exact commit before a resume packages anything', () => {
    const evidence = workflow.jobs.quality_evidence;
    expect(evidence.needs).toBe('release_context');
    expect(evidence.permissions).toEqual({ actions: 'read', contents: 'read' });
    const check = evidence.steps.at(-1);
    expect(check.run).toBe('node scripts/quality/release-quality-evidence.mjs');
    expect(check['continue-on-error']).toBeFalsy();
    expect(check.env.TARGET_SHA).toBe('${{ needs.release_context.outputs.target_sha }}');
    const candidate = parse(fs.readFileSync('.github/workflows/release-candidate-quality.yml', 'utf8'));
    expect(Object.values(candidate.jobs).map(job => `${workflow.jobs.release_candidate.name} / ${job.name}`))
      .toContain(RELEASE_ACCEPTANCE_JOB);
    expect(workflow['run-name']).toBe("Release (${{ inputs.stage || 'full' }}) @ ${{ github.sha }}");
  });

  it('routes each package stage alone and rebuilds selected producers for assembly', () => {
    const stageJobs = { linux: workflow.jobs.linux_package, macos: workflow.jobs.macos_package,
      windows: workflow.jobs.windows_package };
    for (const [stage, job] of Object.entries(stageJobs)) {
      expect(job.if).toContain(`inputs.stage == '${stage}'`);
      expect(job.if).toContain("inputs.stage == 'assembly'");
    }
    expect(workflow.jobs.assemble_draft.if).toContain("inputs.stage == 'assembly'");
    expect(workflow.jobs.assemble_draft.if).toContain("needs.linux_package.result == 'success'");
    expect(workflow.jobs.assemble_draft.if).toContain("needs.macos_package.result == 'success'");
    expect(workflow.jobs.assemble_draft.if).toContain("needs.windows_package.result == 'success'");
  });

  it('keeps draft assembly reusable-only and identity-bound to same-run producers', () => {
    expect(assembly.on.workflow_dispatch).toBeUndefined();
    expect(Object.keys(assembly.on.workflow_call.inputs)).toEqual([
      'android_artifact_name', 'android_sha', 'ios_artifact_name', 'ios_sha', 'linux_artifact_name', 'linux_sha', 'macos_artifact_name', 'macos_sha',
      'release_intent_digest', 'target_sha', 'target_version',
      'windows_artifact_name', 'windows_sha'
    ]);
    expect(assembly.jobs.assemble.env.TARGET_SHA).toBe('${{ inputs.target_sha }}');
  });

  it('passes only the declared platform secret sets and grants write only to assembly', () => {
    expect(Object.keys(workflow.jobs.macos_package.secrets)).toHaveLength(7);
    expect(Object.keys(workflow.jobs.windows_package.secrets)).toEqual([
      'AZURE_CLIENT_ID', 'AZURE_SUBSCRIPTION_ID', 'AZURE_TENANT_ID'
    ]);
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(workflow.jobs.macos_package.permissions.contents).toBe('read');
    expect(workflow.jobs.windows_package.permissions.contents).toBe('read');
    expect(workflow.jobs.linux_package.permissions).toEqual({
      'artifact-metadata': 'write', attestations: 'write', contents: 'read', 'id-token': 'write'
    });
    expect(workflow.jobs.assemble_draft.permissions).toEqual({ actions: 'read', contents: 'write' });
    expect(assembly.permissions).toEqual({ actions: 'read', contents: 'write' });
    expect(source.match(/contents: write/gu)).toHaveLength(1);
  });

  it('keeps selected asset validation and same-run downloads', () => {
    const downloads = assembly.jobs.assemble.steps.filter(step => step.uses?.startsWith('actions/download-artifact@634f93cb2916e3fdff6788551b99b062d0335ce0'));
    for (const platform of ['macos', 'windows', 'linux', 'ios', 'android']) {
      expect(downloads.some(step => step.with.path === `release-assets/${platform}`)).toBe(true);
    }
    expect(assemblySource).not.toContain('run-id:');
    expect(assemblySource).not.toContain('repository:');
    expect(assemblySource).toContain('node scripts/release-assembly-assets.mjs');
    expect(assemblySource).toContain('--output-root=release-assets/upload');
    expect(assemblySource).toContain('node scripts/release-asset-contract.mjs list');
    expect(assemblySource).toContain('node scripts/release-asset-contract.mjs verify');
  });

  it('guards stale runs and reconciles only an unpublished draft', () => {
    expect(assemblySource).toContain('git ls-remote origin refs/heads/release');
    expect(assemblySource).toContain('RELEASE_TIP_SHA="$remote_sha" node scripts/release-tip-contract.mjs');
    expect(assemblySource).toContain('Another unpublished release draft must be retired first');
    expect(assemblySource).toContain('test "$draft_state" = "true"');
    expect(assemblySource).toContain('gh release create "$tag" --draft');
    expect(assemblySource).toContain('gh release edit "$tag" --target "$TARGET_SHA"');
    expect(assemblySource).toContain('gh release delete-asset "$tag" "$asset" --yes');
    expect(assemblySource).toContain('gh release upload "$tag" --clobber');
    expect(assemblySource).toContain("--jq '[.assets[].name]'");
    expect(assemblySource).not.toContain('gh release delete "$tag"');
    expect(assemblySource).not.toContain('releases/github/${tag}.md');
  });
});

it('refuses to touch Draft assets while the same tag is being published', () => {
  const run = assembly.jobs.assemble.steps.find(step => step.name === 'Reconcile the single unpublished draft').run;
  const publish = parse(fs.readFileSync('.github/workflows/release-publish.yml', 'utf8'));
  expect(publish['run-name']).toBe('Release publish ${{ inputs.tag }}');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'release-assembly-guard-'));
  const guard = run.slice(run.indexOf('publishing='), run.indexOf('other_drafts='));
  const attempt = runs => spawnSync('bash', ['-c', `set -euo pipefail
    gh() { while [[ "$1" != --jq ]]; do shift; done; jq -r "$2" <<< "$RUNS"; }
    tag=v1.2.3\n${guard}`], { cwd: root, encoding: 'utf8', env: { ...process.env, RUNS: JSON.stringify(runs) } });
  const entry = (displayTitle, status) => ({ databaseId: 7, displayTitle, status });
  try {
    for (const status of ['in_progress', 'queued', 'waiting']) {
      const result = attempt([entry('Release publish v1.2.3', status)]);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Cancel the hosted publication of v1.2.3');
    }
    const clear = attempt([entry('Release publish v1.2.3', 'completed'), entry('Release publish v1.2.4', 'queued')]);
    expect(clear.status, clear.stderr).toBe(0);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
  for (const change of ['gh release edit', 'gh release create', 'gh release delete-asset', 'gh release upload']) {
    expect(run.indexOf(change)).toBeGreaterThan(run.indexOf('publishing='));
  }
});

it('requires both SHA-bound responsiveness modes and rejects incomplete or failing evidence', () => {
  const run = linuxResponsiveness.jobs['linux-responsiveness'].steps
    .find(step => step.name === 'Verify SHA-bound responsiveness evidence').run;
  const script = run.split("<<'NODE'\n")[1].split('\nNODE')[0];
  const receipt = mode => ({ targetSha: 'candidate', failures: [], overlappingSampleCount: 8,
    limits: { minimumOverlappingSamples: 8 }, workload: { result: { mode } } });
  const slow = { ...receipt('new'), failures: ['workload exceeded'] };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'responsiveness-evidence-'));
  const output = path.join(root, '.tmp/playwright-results/desktop');
  try {
    const cases = [
      { values: [receipt('new'), receipt('existing')], passes: true },
      { values: [receipt('new')], passes: false },
      { values: [receipt('new'), receipt('new')], passes: false },
      { values: [receipt('new'), { ...receipt('existing'), targetSha: 'other' }], passes: false },
      { values: [receipt('new'), { ...receipt('existing'), failures: ['workload exceeded'] }], passes: false },
      { values: [{ ...receipt('new'), overlappingSampleCount: 7 }, receipt('existing')], passes: false },
      { values: [slow, receipt('new'), receipt('existing')], directories: ['new', 'new-retry1', 'existing'], passes: true },
      { values: [receipt('new'), slow, receipt('existing')], directories: ['new', 'new-retry1', 'existing'], passes: false },
      { values: [receipt('new'), receipt('new')], directories: ['new', 'new-retry1'], passes: false }
    ];
    for (const { values, passes, directories } of cases) {
      fs.rmSync(output, { recursive: true, force: true });
      for (const [index, value] of values.entries()) {
        const directory = path.join(output, directories?.[index] ?? String(index));
        fs.mkdirSync(directory, { recursive: true });
        fs.writeFileSync(path.join(directory, 'sync-pack-load-responsiveness.json'), JSON.stringify(value));
      }
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: root, encoding: 'utf8', env: { ...process.env, TARGET_SHA: 'candidate' }
      });
      expect(result.status === 0, result.stderr).toBe(passes);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
