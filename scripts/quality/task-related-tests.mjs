/* global console, process */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { buildRelatedTestSteps } from './quality-fast-related-tests.mjs';
import { capturePreflight, planPreflightSelection } from './remote-quality-preflight-plan.mjs';

const USAGE = 'usage: node scripts/with-resource-gate.mjs node-heavy -- npm run test:related -- '
  + '(<commit>... | --base <commit>) [--list]';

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
  return [...new Set([...plan.entries.map(({ file }) => file), ...imported])]
    .filter((file) => existsSync(path.join(cwd, file))).sort();
}

async function main(args) {
  const { list, ...selection } = parseTaskArgs(args);
  const files = await selectTaskTests(selection);
  console.log(`[test:related] ${files.length} test file(s) reach these changes`);
  if (list) return files.forEach((file) => console.log(`  ${file}`));
  // Worker tests load compiled output. tsc still emits on a type error, so another session's one is reported, not fatal.
  if (files.some((file) => file.startsWith('electron/'))
    && spawnSync('npm', ['run', 'electron:compile'], { stdio: 'inherit' }).status !== 0) {
    console.error('[test:related] electron:compile reported errors; check whose they are');
    process.exitCode = 1;
  }
  // Both runtimes always run, so one failure does not hide the other's.
  for (const step of buildRelatedTestSteps(files)) {
    console.log(`[test:related] running: ${step.label}`);
    if (spawnSync(process.execPath, step.args, { stdio: 'inherit' }).status !== 0) process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`[test:related] ${error.message}`);
    process.exitCode = 1;
  });
}
