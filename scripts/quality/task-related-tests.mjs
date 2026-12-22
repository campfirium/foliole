/* global console, process, setTimeout */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { buildRelatedTestSteps } from './quality-fast-related-tests.mjs';
import { capturePreflight, planPreflightSelection } from './remote-quality-preflight-plan.mjs';
import { isPreflightTestFile } from './remote-quality-preflight-select.mjs';
import { affectedSpecs, droppedNames, isSpecFile } from './task-related-specs.mjs';

const USAGE = 'usage: node scripts/quality/task-related-tests.mjs (<commit>... | --base <commit>) [--list]';
const SCRIPT = fileURLToPath(import.meta.url);
const GATE = path.join(path.dirname(SCRIPT), '../with-resource-gate.mjs');
// Each batch takes the resource gate on its own, so other sessions get a turn between batches.
const BATCH_FILES = 150;
// The gate is not a queue: a waiter polls every second, so leave it time to take the free lock.
const YIELD_MS = 3_000;
// A task waits for about one batch; a wider reach keeps the name matches and leaves the rest to centralized QA.
const TASK_FILES = 150;

export function parseTaskArgs(args) {
  const list = args.includes('--list');
  const rest = args.filter((arg) => arg !== '--list');
  if (rest[0] === '--base' && rest.length === 2) return { base: rest[1], commits: [], list };
  if (rest.length === 0 || rest.some((arg) => arg.startsWith('-'))) throw new Error(USAGE);
  return { commits: rest, list };
}

function capture(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: options.cwd, shell: false });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => resolve({ code: 1, stderr: error.message, stdout }));
    child.on('exit', (code) => resolve({ code: code ?? 1, stderr, stdout }));
  });
}

// A manifest or config change makes Vitest select every test, so only source files enter the import graph.
const SOURCE_FILE = /^(?:electron|lib|scripts|src)\/.+\.(?:[cm]?js|tsx?)$/u;

// Tests that import a changed file through any number of modules. A file the shared test setup imports
// reaches every test, which says nothing about it, so it is left to name matching.
async function importingTests(files, cwd) {
  const { createVitest } = await import('vitest/node');
  const vitest = await createVitest('test', { related: [], watch: false });
  const tests = new Set();
  const everywhere = [];
  try {
    const total = (await vitest.globTestSpecifications()).length;
    for (const file of files) {
      vitest.config.related = [path.join(cwd, file)];
      const specifications = await vitest.getRelevantTestSpecifications();
      if (specifications.length === total) everywhere.push(file);
      else specifications.forEach(({ moduleId }) => tests.add(path.relative(cwd, moduleId)));
    }
  } finally {
    await vitest.close();
  }
  if (everywhere.length > 0) {
    console.log(`[test:related] reached by every test, selected by name only: ${everywhere.join(', ')}`);
  }
  return [...tests];
}

// Name matching adds the contract tests that read a source file instead of importing it.
export async function selectTaskTests({ base, commits = [], cwd = process.cwd(), runner = capture }) {
  const git = (args) => capturePreflight(runner, 'git', args, cwd);
  let only;
  if (commits.length > 0) {
    const shown = await git(['show', '--name-only', '--no-renames', '--format=', ...commits]);
    only = [...new Set(shown.split('\n').filter(Boolean))];
  }
  const plan = await planPreflightSelection({
    base: base ?? `${commits[0]}~1`, cwd, head: 'HEAD', only, runner,
    readText: (file) => (existsSync(path.join(cwd, file)) ? readFileSync(path.join(cwd, file), 'utf8') : '')
  });
  const changed = plan.changedFiles.filter((file) => SOURCE_FILE.test(file) && existsSync(path.join(cwd, file)));
  const imported = await importingTests(changed, cwd);
  const present = (files) => [...new Set(files)].filter((file) => existsSync(path.join(cwd, file))).sort();
  const named = plan.entries.map(({ file }) => file);
  return { all: present([...named, ...imported.filter(isPreflightTestFile)]), named: present(named) };
}

export function withinTaskLimit({ all, named }, limit = TASK_FILES) {
  return all.length > limit ? { files: named, left: all.length - named.length } : { files: all, left: 0 };
}

export function batches(files, size = BATCH_FILES) {
  return Array.from({ length: Math.ceil(files.length / size) }, (_, index) => files.slice(index * size, (index + 1) * size));
}

function gated(command) {
  return spawnSync(process.execPath, [GATE, 'node-heavy', '--', ...command], { stdio: 'inherit' }).status === 0;
}

// Both runtimes always run, so one failure does not hide the other's.
function runBatch(files) {
  for (const step of buildRelatedTestSteps(files)) {
    console.log(`[test:related] running: ${step.label}`);
    if (spawnSync(process.execPath, step.args, { stdio: 'inherit' }).status !== 0) process.exitCode = 1;
  }
}

export async function droppedNameSpecs({ base, commits = [], cwd = process.cwd(), runner = capture }) {
  const git = (args) => capturePreflight(runner, 'git', args, cwd);
  const diff = await git(commits.length > 0
    ? ['show', '--format=', '--unified=0', '--no-renames', ...commits]
    : ['diff', '--unified=0', '--no-renames', base, 'HEAD']);
  const specs = (await git(['ls-files', 'tests', 'android', 'ios'])).split('\n').filter(isSpecFile);
  return affectedSpecs(droppedNames(diff), specs, (file) => readFileSync(path.join(cwd, file), 'utf8'));
}

function reportSpecs(specs) {
  if (specs.length === 0) return;
  console.log(`[test:related] ${specs.length} desktop, mobile or native test file(s) still use a removed name; `
    + 'run the desktop ones hidden, register the mobile ones for centralized acceptance:');
  specs.forEach(([file, names]) => console.log(`  ${file} <- ${names.slice(0, 3).join(' | ')}`));
}

async function main(args) {
  if (args[0] === '--batch') return runBatch(args.slice(1));
  const { list, ...selection } = parseTaskArgs(args);
  const { files, left } = withinTaskLimit(await selectTaskTests(selection));
  const leftNote = left > 0
    ? `${left} more reach these changes only through imports (over ${TASK_FILES} in total), left to centralized QA`
    : '';
  console.log(`[test:related] ${files.length} test file(s) to run${leftNote && `; ${leftNote}`}`);
  const specs = await droppedNameSpecs(selection);
  if (list) {
    files.forEach((file) => console.log(`  ${file}`));
    return reportSpecs(specs);
  }
  const started = Date.now();
  const failed = [];
  // Worker tests load compiled output. tsc still emits on a type error, so another session's one is reported, not fatal.
  if (files.some((file) => file.startsWith('electron/')) && !gated(['npm', 'run', 'electron:compile'])) {
    failed.push('electron:compile (check whose errors they are)');
  }
  const groups = batches(files);
  for (const [index, group] of groups.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, YIELD_MS));
    console.log(`[test:related] batch ${index + 1}/${groups.length}`);
    if (!gated([process.execPath, SCRIPT, '--batch', ...group])) failed.push(`batch ${index + 1}`);
  }
  console.log(`[test:related] ${files.length} file(s) in ${((Date.now() - started) / 60_000).toFixed(1)} min`
    + (failed.length > 0 ? `; FAILED: ${failed.join(', ')}` : '; all batches passed'));
  if (failed.length > 0) process.exitCode = 1;
  if (leftNote) console.log(`[test:related] ${leftNote}`);
  reportSpecs(specs);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`[test:related] ${error.message}`);
    process.exitCode = 1;
  });
}
