/* global console, process */

import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { runRelatedTests } from './quality-fast-related-tests.mjs';
import { capturePreflight, planPreflightSelection } from './remote-quality-preflight-plan.mjs';

const EVERY_TEST = { budgetSeconds: Infinity, heavySeconds: Infinity };
const SCHEMA_PATH = /^(?:lib\/core\/database|electron\/database)\/(?!.*\.test\.)[^/]*(?:migration|schema)[^/]*\.ts$/iu;
const UI_PATH = /^src\/(?:app|features)\/(?!.*\.test\.).*\.tsx?$/u;

// Selection by name misses two kinds of tests: database tests that reach a schema step only by opening a
// library, and whole-app smoke tests that never name the screen they render.
export function blindSpotTests(changedFiles, testFiles) {
  const wanted = [];
  if (changedFiles.some((file) => SCHEMA_PATH.test(file))) wanted.push(/^(?:electron|lib)\//u);
  if (changedFiles.some((file) => UI_PATH.test(file))) wanted.push(/^src\/test\/app-smoke/u);
  return testFiles.filter((file) => /\.test\.(?:mjs|ts|tsx)$/u.test(file)
    && wanted.some((pattern) => pattern.test(file)));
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

export async function selectTaskTests({ base, cwd = process.cwd(), head = 'HEAD', revision = false, runner = capture }) {
  const plan = await planPreflightSelection({
    base, budget: EVERY_TEST, cap: Infinity, cwd, head, revision, runner
  });
  const listed = await capturePreflight(runner, 'git', ['ls-files', 'electron', 'lib', 'src/test'], cwd);
  const files = plan.run.map(({ file }) => file);
  return [...new Set([...files, ...blindSpotTests(plan.changedFiles, listed.split('\n'))])].sort();
}

async function main(args) {
  const [flag, base, list] = args;
  if (flag !== '--base' || !base) throw new Error('usage: node scripts/with-resource-gate.mjs node-heavy -- npm run test:related -- --base <commit> [--list]');
  const dirty = spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' }).stdout.trim();
  if (dirty) console.log('[test:related] uncommitted changes do not select tests; commit the task first');
  const files = await selectTaskTests({ base });
  console.log(`[test:related] ${files.length} test file(s) reach the changes since ${base}`);
  if (list === '--list') return files.forEach((file) => console.log(`  ${file}`));
  // Worker tests load compiled output; a stale dist/electron reports failures the code does not have.
  if (files.some((file) => file.startsWith('electron/'))
    && spawnSync('npm', ['run', 'electron:compile'], { stdio: 'inherit' }).status !== 0) {
    throw new Error('electron:compile failed');
  }
  if (files.length > 0) await runRelatedTests(files);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`[test:related] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
