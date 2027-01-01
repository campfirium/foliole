// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { assertQaPrepared, assertReleasePrepared, QA_ITEMS, recordPreparation, RELEASE_ITEMS } from './release-preparation.mjs';

const COPY = 'src/shared/localization/locales/enDesktop.ts';
let cwd;
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function commit(files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    writeFileSync(path.join(cwd, file), text);
  }
  git('add', '.');
  git('commit', '-m', 'change');
  return git('rev-parse', 'HEAD');
}
const record = (target, item, options = {}) => recordPreparation({ cwd, target, item, status: 'done', note: 'ok', ...options });
const recordRelease = version => Object.keys(RELEASE_ITEMS).forEach(item => record(version, item));
const release = () => assertReleasePrepared({ cwd, sha: git('rev-parse', 'HEAD') });

beforeEach(() => {
  cwd = mkdtempSync(path.join(tmpdir(), 'release-preparation-'));
  git('init', '-b', 'dev');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  commit({ 'package.json': '{"version":"1.0.0"}', '.github/release-intent.json': '{"version":"1.1.0"}',
    [COPY]: "export const a = 'One';\n", 'src/app.ts': '1\n' });
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

it('refuses a release push until every line is settled for that version', () => {
  recordRelease('1.0.9');
  expect(release).toThrow(/scope: not recorded/u);
  for (const item of Object.keys(RELEASE_ITEMS).filter(name => name !== 'review')) record('1.1.0', item);
  expect(release).toThrow(/review: not recorded/u);
  recordPreparation({ cwd, target: '1.1.0', item: 'review', status: 'not-needed', note: 'nothing changed' });
  expect(release).not.toThrow();
});

it('keeps settled lines through release-only commits and reopens them when their subject changes', () => {
  recordRelease('1.1.0');
  commit({ 'package.json': '{"version":"1.1.0"}', 'releases/notes.md': 'x', 'src/app.test.ts': 'x',
    'src/shared/localization/locales/de/desktop.json': '{}' });
  expect(release).not.toThrow();
  commit({ 'src/app.ts': '2\n' });
  expect(release).toThrow(/review: changed since it was settled: src\/app\.ts/u);
  record('1.1.0', 'review');
  commit({ [COPY]: "export const a = 'Two';\n" });
  expect(release).toThrow(/wording: changed since it was settled/u);
  commit({ 'package.json': '{"version":"1.1.0","dependencies":{"a":"2"}}' });
  expect(release).toThrow(/review: .*package\.json/u);
});

it('refuses lines recorded on a commit the candidate does not contain', () => {
  git('switch', '-c', 'side');
  const side = commit({ 'side.txt': 'x' });
  git('switch', 'dev');
  recordRelease('1.1.0');
  record('1.1.0', 'dependencies', { sha: side });
  expect(release).toThrow(/dependencies: recorded at .* does not contain/u);
});

it('requires fresh dependencies and wording for quality, and the whole list while a release is being prepared', () => {
  const qa = () => assertQaPrepared({ cwd });
  expect(qa).toThrow(/dependencies: not recorded/u);
  for (const item of QA_ITEMS) record('qa', item);
  expect(qa).not.toThrow();
  expect(() => assertQaPrepared({ cwd, now: new Date(Date.now() + 4 * 86_400_000) })).toThrow(/three days/u);
  record('1.1.0', 'scope');
  expect(qa).toThrow(/Quality for release 1\.1\.0[\s\S]*review: not recorded/u);
  git('branch', 'release');
  expect(qa).not.toThrow();
  git('branch', '-D', 'release');
  commit({ 'package.json': '{"version":"1.1.0"}' });
  expect(qa).not.toThrow();
});

it('stops the actual quality workspace entry before it prepares anything', () => {
  const start = (...extra) => spawnSync(process.execPath, [path.resolve('scripts/quality/qa-workspace.mjs'), 'start',
    '--volume', cwd, '--path', path.join(cwd, 'qa'), '--owner', 'test', ...extra],
  { cwd, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '' } });
  expect(start().stderr).toContain('Starting the quality run is refused');
  for (const item of QA_ITEMS) record('qa', item);
  expect(start().stderr).toContain('not a mounted filesystem');
  git('switch', '-c', 'preview');
  rmSync(path.join(cwd, '.git/foliole-release-preparation.json'));
  expect(start('--source', 'preview').stderr).toContain('not a mounted filesystem');
});
