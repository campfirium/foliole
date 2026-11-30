#!/usr/bin/env node
/* global console, process */

// Builds the frozen edge sample library used by electron/sync/syncEdgeLibrary.integration.test.ts.
// Rerun only when electron/database/syncEdgeLibrarySeed.testSupport.ts gains material; tests reuse the output.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = process.cwd();
const FIXTURE_ROOT = path.join(ROOT, 'electron/database/fixtures/sync-edge-library');
const TEMP_ROOT = path.join(ROOT, '.tmp/sync-edge-library-generation');
const SEED_TEST = path.join(ROOT, 'electron/syncEdgeLibrarySeed.generated.test.ts');

const SEED_TEST_SOURCE = String.raw`// @vitest-environment node
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import { it, vi } from 'vitest';

const out = process.env.SEED_OUT;
vi.mock('./ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(out, 'app-data'), app_cache_dir: path.join(out, 'cache'),
  app_config_dir: path.join(out, 'config'), app_log_dir: path.join(out, 'logs'),
  documents_dir: path.join(out, 'Documents')
}) }));
// A fixed synthetic host keeps the machine that generated the library out of it.
vi.mock('./sync/companionLanPayloads.js', async (importOriginal) => ({
  ...(await importOriginal()), resolveDesktopHostName: () => 'edge-seed-host'
}));
// PDF text indexing is device-local background work; the library only needs the attachment itself.
vi.mock('./database/pdfIndexing.js', async (importOriginal) => ({
  ...(await importOriginal()), enqueuePdfAttachmentIndexing: () => {}
}));

import { closeDatabaseConnection } from './database/connection.js';
import { initializeDatabase } from './database/migrate.js';
import { seedSyncEdgeLibrary } from './database/syncEdgeLibrarySeed.testSupport.js';

it('seeds the sync edge library', async () => {
  initializeDatabase(undefined, { deferSearchIndex: true });
  const counts = await seedSyncEdgeLibrary();
  closeDatabaseConnection();
  writeFileSync(path.join(out, 'counts.json'), JSON.stringify(counts));
}, 600_000);
`;

function copyLibrary(source, destination) {
  for (const entry of readdirSync(source)) {
    const from = path.join(source, entry);
    if (statSync(from).isDirectory()) {
      copyLibrary(from, path.join(destination, entry));
    } else if (!/\.db-(?:wal|shm)$/u.test(entry) && !entry.startsWith('search')) {
      mkdirSync(destination, { recursive: true });
      if (entry.endsWith('.db')) writeFileSync(path.join(destination, `${entry}.gz`), gzipSync(readFileSync(from), { level: 9 }));
      else cpSync(from, path.join(destination, entry));
    }
  }
}

function main() {
  rmSync(TEMP_ROOT, { force: true, recursive: true });
  const out = path.join(TEMP_ROOT, 'out');
  mkdirSync(out, { recursive: true });
  writeFileSync(SEED_TEST, SEED_TEST_SOURCE);
  try {
    execFileSync('npm', ['run', 'test:sqlite:electron', '--', path.relative(ROOT, SEED_TEST)], {
      cwd: ROOT, stdio: 'inherit', env: { ...process.env, SEED_OUT: out }
    });
  } finally {
    rmSync(SEED_TEST, { force: true });
  }
  rmSync(FIXTURE_ROOT, { force: true, recursive: true });
  copyLibrary(path.join(out, 'Documents'), path.join(FIXTURE_ROOT, 'Documents'));
  const manifest = {
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
    counts: JSON.parse(readFileSync(path.join(out, 'counts.json'), 'utf8')),
    dataOrigin: 'deterministic synthetic edge library; no user data'
  };
  writeFileSync(path.join(FIXTURE_ROOT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  rmSync(TEMP_ROOT, { force: true, recursive: true });
  console.log(`generated sync edge library: ${JSON.stringify(manifest.counts)}`);
}

main();
