#!/usr/bin/env node
/* global console, process */

// Everything that changes the product is finished before the quality run and the release push that
// carry it. This records each finished line against the exact commit, and the two real entry points
// read it: `quality:qa:workspace start` and the pre-push hook for the release branch.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { classifyReleasePath, versionOnlyChange } from './quality/release-quality-reuse.mjs';
import { isTestOnlyFile } from './quality/test-only-files.mjs';

export const RELEASE_ITEMS = {
  scope: 'unfinished feature choices and the earliest publication time, asked once',
  dependencies: 'direct updates, then the indirect dependency refresh',
  wording: 'English and Simplified Chinese interface wording',
  help: 'user guide check',
  review: 'static review of the interval and its corrections'
};
export const QA_ITEMS = ['dependencies', 'wording'];
const QA_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const VERSION = /^\d+\.\d+\.\d+$/u;
const SOURCE_COPY = /^src\/shared\/localization\/locales\/(?:en|zhHans)[^/]*\.ts$/u;

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'] });
}

function succeeds(read) {
  try { read(); return true; } catch { return false; }
}

function readAt(cwd, revision, file) {
  try { return git(cwd, 'show', `${revision}:${file}`); } catch { return null; }
}

export function preparationPath(cwd) {
  return path.join(git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim(),
    'foliole-release-preparation.json');
}

export function readPreparation(cwd) {
  const file = preparationPath(cwd);
  if (!existsSync(file)) return { schemaVersion: 1, release: null, qa: { items: {} } };
  const state = JSON.parse(readFileSync(file, 'utf8'));
  if (state.schemaVersion !== 1) throw new Error(`Unsupported release preparation record: ${file}`);
  return state;
}

export function recordPreparation({ cwd, target, item, status, note, sha = 'HEAD', now = new Date() }) {
  if (target !== 'qa' && !VERSION.test(target ?? '')) throw new Error('--for must be qa or a version such as 1.2.3');
  const allowed = target === 'qa' ? QA_ITEMS : Object.keys(RELEASE_ITEMS);
  if (!allowed.includes(item)) throw new Error(`--item must be ${allowed.join('|')}`);
  if (!note?.trim()) throw new Error('record the result with --done "<result>" or --not-needed "<reason>"');
  const state = readPreparation(cwd);
  const entry = { status, note: note.trim(), at: now.toISOString(),
    sha: git(cwd, 'rev-parse', '--verify', `${sha}^{commit}`).trim() };
  if (target === 'qa') state.qa.items[item] = entry;
  else {
    if (state.release?.version !== target) state.release = { version: target, items: {} };
    state.release.items[item] = entry;
  }
  writeFileSync(preparationPath(cwd), `${JSON.stringify(state, null, 2)}\n`);
  return entry;
}

function staleFiles(cwd, item, from, to) {
  if (!['wording', 'review'].includes(item)) return [];
  const version = JSON.parse(readAt(cwd, to, 'package.json') ?? '{}').version;
  return git(cwd, 'diff', '--name-only', '--no-renames', from, to).split('\n').filter(Boolean).filter(file => {
    if (item === 'wording') return SOURCE_COPY.test(file);
    if (isTestOnlyFile(file)) return false;
    const kind = classifyReleasePath(file);
    return kind === 'version' ? !versionOnlyChange(file, readAt(cwd, from, file), readAt(cwd, to, file), version)
      : kind === 'other';
  });
}

/** Lists what still has to be settled before `sha` may be checked or pushed. */
export function preparationProblems({ cwd, sha, items, entries, maxAgeMs, now = new Date() }) {
  const problems = [];
  for (const item of items) {
    const entry = entries?.[item];
    if (!entry) { problems.push(`${item}: not recorded (${RELEASE_ITEMS[item]})`); continue; }
    if (!succeeds(() => git(cwd, 'merge-base', '--is-ancestor', entry.sha, sha))) {
      problems.push(`${item}: recorded at ${entry.sha.slice(0, 9)}, which this commit does not contain`);
      continue;
    }
    if (maxAgeMs && now - new Date(entry.at) > maxAgeMs) {
      problems.push(`${item}: recorded more than three days ago`);
      continue;
    }
    const files = staleFiles(cwd, item, entry.sha, sha);
    if (files.length) {
      problems.push(`${item}: changed since it was settled: ${files.slice(0, 5).join(', ')}${files.length > 5 ? ', …' : ''}`);
    }
  }
  return problems;
}

function refuse(action, target, problems) {
  if (!problems.length) return;
  throw new Error(`${action} is refused until the preparation is settled:\n- ${problems.join('\n- ')}\n`
    + `Finish each line, then record it: npm run release:prepare -- record --for ${target} --item <item> `
    + '--done "<result>" (or --not-needed "<reason>")');
}

export function assertReleasePrepared({ cwd = process.cwd(), sha }) {
  const { version } = JSON.parse(git(cwd, 'show', `${sha}:.github/release-intent.json`));
  const { release } = readPreparation(cwd);
  refuse(`Pushing release ${version}`, version, preparationProblems({ cwd, sha,
    items: Object.keys(RELEASE_ITEMS), entries: release?.version === version ? release.items : {} }));
}

export function assertQaPrepared({ cwd = process.cwd(), sha = 'HEAD', now = new Date() }) {
  const state = readPreparation(cwd);
  // From the first recorded line until `release` is cut, a dev quality run is the one the release will use.
  const preparing = state.release
    && JSON.parse(readAt(cwd, sha, 'package.json') ?? '{}').version !== state.release.version
    && !succeeds(() => git(cwd, 'rev-parse', '--verify', '--quiet', 'refs/heads/release'));
  if (preparing) {
    refuse(`Quality for release ${state.release.version}`, state.release.version, preparationProblems({ cwd, sha,
      items: Object.keys(RELEASE_ITEMS), entries: state.release.items }));
  } else {
    refuse('Starting the quality run', 'qa', preparationProblems({ cwd, sha, items: QA_ITEMS,
      entries: state.qa.items, maxAgeMs: QA_MAX_AGE_MS, now }));
  }
}

function main(args) {
  const [command, ...rest] = args;
  const options = {};
  for (let index = 0; index < rest.length; index += 2) {
    const name = rest[index].replace(/^--/u, '');
    if (!['for', 'item', 'done', 'not-needed', 'sha'].includes(name) || rest[index + 1] === undefined) {
      throw new Error(`bad argument ${rest[index]}`);
    }
    options[name] = rest[index + 1];
  }
  const cwd = process.cwd();
  if (command === 'status') return console.log(JSON.stringify(readPreparation(cwd), null, 2));
  if (command !== 'record' || (options.done === undefined) === (options['not-needed'] === undefined)) {
    throw new Error('usage: release-preparation.mjs status | record --for <qa|version> --item <item> '
      + '(--done "<result>" | --not-needed "<reason>") [--sha <commit>]');
  }
  const entry = recordPreparation({ cwd, target: options.for, item: options.item, sha: options.sha,
    status: options.done === undefined ? 'not-needed' : 'done', note: options.done ?? options['not-needed'] });
  console.log(`[release-preparation] ${options.for} ${options.item}: ${entry.status} at ${entry.sha.slice(0, 9)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`[release-preparation] ${error.message}`);
    process.exitCode = 1;
  }
}
