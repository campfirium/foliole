// @vitest-environment node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { createChainVerdict, fullChainStages, QA_BASELINE_REUSE, RELEASE_LANE, RELEASE_OWN_STAGES } from './chain-verdict.mjs';
import { classifyReleasePath, evaluateBaselineEvidence, runReleaseQualityReuse } from './release-quality-reuse.mjs';

const repository = 'campfirium/foliole';
const roots = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function write(cwd, file, content) {
  fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
  fs.writeFileSync(path.join(cwd, file), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
}

const lock = version => ({ name: 'foliole', version, lockfileVersion: 3,
  packages: { '': { name: 'foliole', version, dependencies: { a: '1.0.0' } }, 'node_modules/a': { version: '1.0.0' } } });

const GRADLE = 'android/app/build.gradle';
const PROJECT = 'ios/App/App.xcodeproj/project.pbxproj';
const gradle = (version, code = '1') => `        versionCode providers.gradleProperty("folioleVersionCode").getOrElse("${code}").toInteger()
        versionName providers.gradleProperty("folioleVersionName").getOrElse("${version}")\n`;
const project = (app, share = app, target = '18.0') => `\t\t\t\tMARKETING_VERSION = ${app};
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = ${target};\n\t\t\t\tMARKETING_VERSION = ${share};\n`;

function repo() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'release-quality-reuse-'));
  roots.push(cwd);
  git(cwd, 'init', '-q', '-b', 'dev');
  git(cwd, 'config', 'user.email', 'test@example.invalid');
  git(cwd, 'config', 'user.name', 'Test');
  write(cwd, 'package.json', { name: 'foliole', version: '0.8.2', scripts: { test: 'vitest' } });
  write(cwd, 'package-lock.json', lock('0.8.2'));
  write(cwd, '.github/release-intent.json', { schemaVersion: 1, version: '0.8.2' });
  write(cwd, 'docs/cloud-fetching/worker.js', 'export default { version: 1 };\n');
  write(cwd, GRADLE, gradle('0.8.2'));
  write(cwd, PROJECT, project('0.8.2'));
  write(cwd, 'src/app/main.ts', 'export const a = 1;\n');
  write(cwd, 'src/shared/localization/locales/en.ts', 'export const en = { hi: "Hi" };\n');
  write(cwd, 'src/shared/localization/locales/de/settings.json', { hi: 'Hallo' });
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', 'base');
  return { cwd, base: git(cwd, 'rev-parse', 'HEAD') };
}

function release(cwd, base, edit = () => {}, baseline = { runId: '77', sha: base }) {
  write(cwd, 'package.json', { name: 'foliole', version: '0.8.3', scripts: { test: 'vitest' } });
  write(cwd, 'package-lock.json', lock('0.8.3'));
  write(cwd, '.github/release-intent.json', { schemaVersion: 1, version: '0.8.3',
    ...(baseline ? { qualityBaseline: baseline } : {}) });
  write(cwd, GRADLE, gradle('0.8.3'));
  write(cwd, PROJECT, project('0.8.3'));
  edit(cwd);
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', 'release');
  return git(cwd, 'rev-parse', 'HEAD');
}

function evidence(sha, { lane = 'dev-remote', selection = 'all', path: workflowPath = '.github/workflows/remote-quality.yml',
  failed = false, conclusion = 'success', headSha = sha } = {}) {
  const stages = selection === 'all' ? fullChainStages(lane) : [selection];
  const needs = Object.fromEntries(stages.map((stage, index) => [stage, {
    result: failed && index === 0 ? 'failure' : 'success', outputs: { accepted_sha: sha }
  }]));
  return {
    run: { id: 77, run_attempt: 1, status: 'completed', conclusion, path: workflowPath, head_sha: headSha,
      repository: { full_name: repository } },
    artifact: { id: 9, name: 'chain-verdict-77-1', expired: false, workflow_run: { id: 77 } },
    receipt: createChainVerdict({ selection, targetSha: sha, needs, runId: 77, runAttempt: 1, lane })
  };
}

function decide(cwd, target, readEvidence) {
  return runReleaseQualityReuse({ cwd, env: { TARGET_SHA: target, GITHUB_REPOSITORY: repository }, readEvidence });
}

describe('release quality reuse', () => {
  it('reuses a passed QA full chain when only version and intent changed', () => {
    const { cwd, base } = repo();
    const target = release(cwd, base);
    const result = decide(cwd, target, ({ runId }) => { expect(runId).toBe('77'); return evidence(base); });
    expect(result).toMatchObject({ reuse: true, localizationChanged: false });
    expect(result.stages).toEqual(['t5-desktop-static', 't6-windows-acceptance', 't6-linux-responsiveness']);
    expect(result.record).toMatchObject({ source: QA_BASELINE_REUSE, run_id: '77', run_attempt: 1, sha: base });
    expect(result.record.changed_files).toEqual(expect.arrayContaining([GRADLE, PROJECT, 'package.json']));
  });

  it('turns the baseline and the stages this release ran into one full release verdict', () => {
    const { cwd, base } = repo();
    const target = release(cwd, base);
    const { stages, record } = decide(cwd, target, () => evidence(base));
    const needs = Object.fromEntries(stages.map(stage => [stage, { result: 'success', outputs: { accepted_sha: target } }]));
    const create = (overrides = {}) => createChainVerdict({ selection: stages.join(','), targetSha: target, needs, runId: 88,
      runAttempt: 1, lane: RELEASE_LANE, reuse: record, ...overrides });
    const receipt = create();
    expect(receipt).toMatchObject({ kind: 'full', verdict: 'passed', accepted_sha: target });
    expect(Object.keys(receipt.stages).sort()).toEqual(fullChainStages(RELEASE_LANE).sort());
    for (const stage of RELEASE_OWN_STAGES) {
      expect(create({ needs: { ...needs, [stage]: { result: 'failure', outputs: {} } } }).verdict).toBe('failed');
      expect(create({ needs: { ...needs, [stage]: { result: 'cancelled', outputs: {} } } }).verdict).toBe('incomplete');
      const rerun = stages.filter(item => item !== stage);
      expect(() => create({ selection: rerun.join(',') })).toThrow('partition');
      expect(() => create({ selection: rerun.join(','), reuse: { ...record, stages: { ...record.stages, [stage]: base } } }))
        .toThrow('must run itself');
    }
    expect(() => create({ reuse: { ...record, stages: { ...record.stages, 't5-static': 'c'.repeat(40) } } })).toThrow('own commit');
    expect(() => create({ reuse: { ...record, source: 'other' } })).toThrow('Unknown reuse source');
  });

  it('allows cloud fetching instructions but rejects changes to the bundled Worker', () => {
    const { cwd, base } = repo();
    const readEvidence = () => evidence(base);
    const docs = release(cwd, base, root => write(root, 'docs/cloud-fetching/README.md', '# Setup\n'));
    expect(decide(cwd, docs, readEvidence)).toMatchObject({ reuse: true, localizationChanged: false });

    const worker = 'docs/cloud-fetching/worker.js';
    const target = release(cwd, base, root => write(root, worker, 'export default { version: 2 };\n'));
    const result = decide(cwd, target, readEvidence);
    expect(result.reuse).toBe(false);
    expect(result.reason).toContain(worker);
  });

  it('allows docs, release notes and generated translations, flagging the localization check', () => {
    const { cwd, base } = repo();
    const target = release(cwd, base, root => {
      write(root, 'docs/guide.md', '# guide\n');
      write(root, 'releases/notes/0.8.3.md', 'notes\n');
      write(root, 'src/shared/localization/locales/de/settings.json', { hi: 'Servus' });
      write(root, 'src/shared/localization/locales/ja/settings.json', { hi: 'こんにちは' });
    });
    expect(decide(cwd, target, () => evidence(base))).toMatchObject({ reuse: true, localizationChanged: true });
  });

  it.each([
    ['product code', root => write(root, 'src/app/main.ts', 'export const a = 2;\n')],
    ['English source copy', root => write(root, 'src/shared/localization/locales/en.ts', 'export const en = { hi: "Hey" };\n')],
    ['Simplified Chinese source', root => write(root, 'src/shared/localization/locales/zhHans.ts', 'export const zh = {};\n')],
    ['a workflow', root => write(root, '.github/workflows/t7-release.yml', 'name: x\n')],
    ['a package script', root => write(root, 'package.json', { name: 'foliole', version: '0.8.3', scripts: { test: 'jest' } })],
    ['a dependency', root => write(root, 'package-lock.json', { ...lock('0.8.3'), packages: { ...lock('0.8.3').packages, 'node_modules/a': { version: '1.0.1' } } })],
    ['an Android build setting', root => write(root, GRADLE, gradle('0.8.3').replace('versionCode', 'minSdkVersion'))],
    ['the Android version code', root => write(root, GRADLE, gradle('0.8.3', '2'))],
    ['Android to another version', root => write(root, GRADLE, gradle('0.8.4'))],
    ['an iPhone build setting', root => write(root, PROJECT, project('0.8.3', '0.8.3', '19.0'))],
    ['only one iPhone version', root => write(root, PROJECT, project('0.8.3', '0.8.2'))],
    ['the source of the bundled help', root => write(root, 'docs/help/en/7-sources.md', '# Sources\n')],
    ['the source of the bundled knowledge', root => write(root, 'docs/knowledge/en/a.md', '# A\n')],
    ['another native file', root => write(root, 'android/app/src/main/AndroidManifest.xml', '<manifest/>\n')],
    ['a removed native file', root => fs.rmSync(path.join(root, GRADLE))],
    ['a nested locale path', root => write(root, 'src/shared/localization/locales/de/nested/settings.json', {})]
  ])('falls back to the full chain when the candidate changes %s', (_, edit) => {
    const { cwd, base } = repo();
    const target = release(cwd, base, edit);
    const result = decide(cwd, target, () => { throw new Error('evidence must not be read'); });
    expect(result.reuse).toBe(false);
    expect(result.reason).toContain('more than release content');
  });

  it('falls back without a baseline or when the baseline is not an ancestor', () => {
    const { cwd, base } = repo();
    const noBaseline = release(cwd, base, undefined, null);
    expect(decide(cwd, noBaseline, () => evidence(base)).reason).toContain('names no quality baseline');
    const orphan = 'f'.repeat(40);
    write(cwd, '.github/release-intent.json', { schemaVersion: 1, version: '0.8.3', qualityBaseline: { runId: '77', sha: orphan } });
    git(cwd, 'commit', '-qam', 'bad baseline');
    expect(decide(cwd, git(cwd, 'rev-parse', 'HEAD'), () => evidence(orphan)).reason).toContain('not an ancestor');
  });

  it('rejects a malformed baseline instead of guessing', () => {
    const { cwd, base } = repo();
    const target = release(cwd, base, undefined, { runId: 'latest', sha: base });
    expect(() => decide(cwd, target, () => evidence(base))).toThrow('qualityBaseline');
  });
});

describe('baseline evidence', () => {
  const sha = 'a'.repeat(40);
  const baseline = { runId: '77', sha };
  const check = value => evaluateBaselineEvidence({ evidence: value, baseline, repository });

  it('accepts QA, mobile QA and scheduled dev full passes', () => {
    expect(check(evidence(sha))).toBeNull();
    expect(check(evidence(sha, { lane: 'qa-mobile-beta' }))).toBeNull();
    expect(check(evidence(sha, { lane: 'dev-t7', path: '.github/workflows/t7-hosted-quality.yml' }))).toBeNull();
  });

  it.each([
    ['a failed chain', evidence(sha, { failed: true, conclusion: 'failure' })],
    ['a cancelled run', evidence(sha, { conclusion: 'cancelled' })],
    ['a partial replay', evidence(sha, { selection: 't5-shared' })],
    ['an unrelated workflow', evidence(sha, { path: '.github/workflows/ci.yml' })],
    ['a release lane receipt', evidence(sha, { lane: 'release-t7' })],
    ['a run on another commit', evidence(sha, { headSha: 'b'.repeat(40) })],
    ['an expired receipt', { ...evidence(sha), artifact: { ...evidence(sha).artifact, expired: true } }],
    ['a missing receipt', { run: evidence(sha).run }],
    ['another repository', { ...evidence(sha), run: { ...evidence(sha).run, repository: { full_name: 'other/foliole' } } }]
  ])('rejects %s', (_, value) => {
    expect(check(value)).toEqual(expect.any(String));
  });

  it('classifies only release content as reusable', () => {
    expect(classifyReleasePath('.github/release-intent.json')).toBe('release');
    expect(classifyReleasePath('src/shared/localization/locales/ptBR/settings.json')).toBe('localization');
    expect(classifyReleasePath('src/shared/localization/locales/en/settings.json')).toBe('other');
    expect(classifyReleasePath('src/shared/localization/locales/de.ts')).toBe('other');
    expect(classifyReleasePath('lib/core/localization/appLocaleManifest.json')).toBe('other');
  });
});
