// @vitest-environment node

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const source = fs.readFileSync('.github/workflows/release-windows.yml', 'utf8');
const workflow = parse(source);

describe('release Windows workflow contract', () => {
  it('is a reusable-only package producer with Azure secrets explicitly allowed', () => {
    expect(workflow.name).toBe('Release Windows Package');
    expect(workflow.on.workflow_dispatch).toBeUndefined();
    expect(Object.keys(workflow.on.workflow_call.secrets)).toEqual([
      'AZURE_CLIENT_ID', 'AZURE_SUBSCRIPTION_ID', 'AZURE_TENANT_ID'
    ]);
    expect(workflow.on.workflow_call.outputs.artifact_name.value)
      .toBe('${{ jobs.release-windows.outputs.artifact_name }}');
    expect(workflow.on.workflow_call.outputs.packaged_sha.value)
      .toBe('${{ jobs.release-windows.outputs.packaged_sha }}');
  });

  it('keeps least privilege and one exact lane/ref/SHA/version identity', () => {
    expect(workflow.permissions).toEqual({
      'artifact-metadata': 'write', attestations: 'write', contents: 'read', 'id-token': 'write'
    });
    expect(source).toContain('group: package-${{ inputs.execution_lane }}-${{ inputs.trigger_ref }}-windows');
    expect(source).toContain('TARGET_REF: ${{ inputs.trigger_ref }}');
    expect(source).toContain('RUN_SHA: ${{ github.sha }}');
    expect(source).toContain('ref: ${{ inputs.target_sha }}');
    expect(source).not.toContain('artifact_only');
  });

  it('preserves signing, install smoke, checksum, validation kit, and attestation', () => {
    for (const command of [
      'uses: azure/login@a641126d1b8aa4d1fa005f4f92df94a3a4c4c906 # v3.1.0',
      'write-artifact-signing-builder-config.mjs',
      'npm run windows:package',
      'verify-artifact-signatures.mjs --root artifacts/windows/win-unpacked',
      'desktop-update-packaged-identity.mjs',
      'ref: v${{ inputs.updater_baseline_version }}',
      'scripts/quality/hosted-npm-ci.mjs" --ignore-scripts',
      'node node_modules/electron/install.js',
      'desktop-update-compatibility-gate.mjs',
      'node "scripts/desktop-update-compatibility-gate.mjs"',
      '--electron=.tmp/updater-baseline/node_modules/electron/dist/electron.exe',
      '--updater-module=.tmp/updater-baseline/node_modules/electron-updater',
      'desktop-update-artifact-contract.mjs',
      'node scripts/windows/package-windows.mjs --install-existing',
      'node scripts/windows/installed-app-smoke.mjs',
      'node scripts/windows/windows-validation-kit-build.mjs build',
      'uses: actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6 # v4.2.2'
    ]) expect(source).toContain(command);
    expect(source).not.toContain('ELECTRON_RUN_AS_NODE');
    expect(source).toContain('name: foliole-windows-release');
  });

  it('never mutates a GitHub Release or consumes committed release notes', () => {
    for (const rejected of [
      'contents: write', 'GH_TOKEN', 'gh release', 'releases/github/', 'Copy reviewed release body'
    ]) expect(source).not.toContain(rejected);
  });

  it('accepts a pinned preview build and publishes only its signed installer and checksum', () => {
    const preview = parse(fs.readFileSync('.github/workflows/windows-preview.yml', 'utf8'));
    const job = preview.jobs.package;
    expect(preview.on.workflow_dispatch.inputs.target_sha.required).toBe(true);
    expect(job.if).toBe("github.ref == 'refs/heads/dev'");
    expect(job.uses).toBe('./.github/workflows/release-windows.yml');
    expect(job.with).toMatchObject({
      execution_lane: 'preview',
      target_sha: '${{ inputs.target_sha }}',
      trigger_ref: 'refs/heads/preview',
      updater_baseline_version: ''
    });
    expect(job.permissions.contents).toBe('read');

    const steps = workflow.jobs['release-windows'].steps;
    expect(steps.find((step) => step.id === 'identity').run).toContain(
      'git ls-remote --exit-code origin refs/heads/preview'
    );
    const previewUpload = steps.find((step) => step.if === "inputs.execution_lane == 'preview'");
    expect(previewUpload.with.name).toBe('foliole-windows-preview-${{ inputs.target_sha }}');
    expect(previewUpload.with.path.trim().split('\n')).toEqual([
      'artifacts/windows/*.exe', 'artifacts/windows/SHA256SUMS.txt'
    ]);
    expect(steps.find((step) => step.with?.name === 'foliole-windows-release').if)
      .toBe("inputs.execution_lane == 'release-t7'");
  });
});
