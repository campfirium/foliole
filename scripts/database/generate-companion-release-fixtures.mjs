#!/usr/bin/env node
/* global console, process */

// Builds the frozen old-release phone libraries used by electron/database/companionReleaseUpgrade.integration.test.ts.
// Each library is created and filled by the tagged release's own code, so it carries that release's real schema.
// Run it with the Node version better-sqlite3 is built for.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = process.cwd();
const RELEASES = ['v0.7.10', 'v0.7.14', 'v0.7.15', 'v0.7.17', 'v0.8.3', 'v0.9.0'];
const FIXTURE_ROOT = path.join(ROOT, 'electron/database/fixtures/companion-releases');
const TEMP_ROOT = path.join(ROOT, '.tmp/companion-release-fixture-generation');
const AT = '2026-10-02T00:00:00.000Z';
const FRONTMATTER = '---\ntitle: x\n---\n';
const BODY = `${FRONTMATTER}A paragraph with a highlight inside.`;

const require = createRequire(path.join(ROOT, 'package.json'));
const Database = require('better-sqlite3');

async function loadRelease(release) {
  const source = path.join(TEMP_ROOT, release);
  mkdirSync(source, { recursive: true });
  execFileSync('sh', ['-c', `git archive ${release} lib | tar -x -C "${source}"`], { cwd: ROOT, stdio: 'inherit' });
  symlinkSync(path.join(ROOT, 'node_modules'), path.join(source, 'node_modules'));
  const entry = path.join(source, 'entry.ts');
  writeFileSync(entry, `export { bootstrapCompanionDatabase } from './lib/core/database/companionDatabaseLifecycle.ts';
export { applyConvergentSyncNodesWithDbPort } from './lib/core/sync/syncNodeConvergence.ts';
export { hashText } from './lib/core/sync/syncNodeResolution.ts';\n`);
  const { rolldown } = await import(pathToFileURL(require.resolve('rolldown')).href);
  const bundle = await rolldown({ input: entry, platform: 'node', logLevel: 'silent',
    resolve: { extensionAlias: { '.js': ['.ts', '.js'] } } });
  const file = path.join(source, 'release.mjs');
  await bundle.write({ file, format: 'esm', codeSplitting: false });
  return import(pathToFileURL(file).href);
}

function createPort(sqlite) {
  let open = false;
  const port = {
    connectionIdentity: sqlite,
    async run(sql, params = []) {
      const statement = sqlite.prepare(sql);
      if (statement.reader) { statement.all(...params); return { changes: 0, lastInsertRowId: null }; }
      const result = statement.run(...params);
      return { changes: result.changes, lastInsertRowId: Number(result.lastInsertRowid) };
    },
    async query(sql, params = []) {
      const statement = sqlite.prepare(sql);
      if (statement.reader) return statement.all(...params);
      statement.run(...params);
      return [];
    },
    async transaction(task) {
      if (open) return task(port);
      open = true;
      sqlite.exec('BEGIN');
      try { const result = await task(port); sqlite.exec('COMMIT'); return result; }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
      finally { open = false; }
    }
  };
  return port;
}

function nodeRecords(hashText) {
  const record = (id, kind, text, extra = {}) => ({
    ancestor_version_ids: [], body_text: text, content_hash: hashText(`${id}\n${text}`), host_name: 'Mac',
    object_id: id, object_type: 'node', parent_version_id: null, parent_version_ids: [], updated_at: AT,
    version_created_at: AT, version_id: `v-${id}`,
    snapshot: { anchor_link: null, attachments: [], content: text, created_at: AT, deleted_at: null,
      desired_retention: null, hide_title_heading: false, id, image_regions: null, is_title_manual: false, kind,
      opening_text: null, parent_id: null, position: null, priority: null, reveal: null, title: id, updated_at: AT,
      virtual_filter: null, text_alternatives: [], ...extra }
  });
  const from = BODY.indexOf('highlight');
  return [
    record('article', 'topic', BODY),
    record('card', 'item', 'highlight', { parent_id: 'article', reveal: 'answer', anchor_source_version_id: 'v-article',
      anchor_resolution_status: 'resolved',
      anchor_link: JSON.stringify({ id: 'a', kind: 'highlight', locator: { from, to: from + 9, originalText: 'highlight' } }) }),
    record('plain', 'topic', 'Only text')
  ];
}

async function writeLibrary(release) {
  const code = await loadRelease(release);
  const sqlite = new Database(path.join(TEMP_ROOT, `${release}.db`));
  const port = createPort(sqlite);
  await code.bootstrapCompanionDatabase(port, { allowCreate: true, expectedHostName: 'Phone', now: AT });
  for (const record of nodeRecords(code.hashText)) await code.applyConvergentSyncNodesWithDbPort(port, [record]);
  sqlite.exec('UPDATE nodes SET sync_dirty = 0; UPDATE sync_object_state SET sync_dirty = 0');
  sqlite.prepare(`INSERT INTO node_review (node_id, due, state, stability, difficulty, elapsed_days, scheduled_days, reps, lapses)
    VALUES ('card', ?, 0, 0, 0, 0, 0, 0, 0)`).run(AT);
  sqlite.prepare(`INSERT INTO node_reading_host_state (node_id, host_name, reading_position, updated_at)
    VALUES ('article', 'Phone', ?, ?)`).run(FRONTMATTER.length + 5, AT);
  sqlite.prepare(`INSERT INTO setting_records (key, scope, platform, form_factor, host_name, value_json, content_hash, updated_at)
    VALUES ('display_language', 'user_space', '*', '*', '*', '"en"', 'seed', ?)`).run(AT);
  sqlite.exec('VACUUM');
  const version = sqlite.pragma('user_version', { simple: true });
  writeFileSync(path.join(FIXTURE_ROOT, `${release}.db.gz`), gzipSync(sqlite.serialize(), { level: 9 }));
  sqlite.close();
  const sourceCommit = execFileSync('git', ['rev-parse', `${release}^{commit}`], { cwd: ROOT, encoding: 'utf8' }).trim();
  return { release, sourceCommit, version };
}

rmSync(TEMP_ROOT, { force: true, recursive: true });
rmSync(FIXTURE_ROOT, { force: true, recursive: true });
mkdirSync(FIXTURE_ROOT, { recursive: true });
const libraries = [];
for (const release of RELEASES) libraries.push(await writeLibrary(release));
writeFileSync(path.join(FIXTURE_ROOT, 'manifest.json'),
  `${JSON.stringify({ libraries, dataOrigin: 'deterministic synthetic library; no user data' }, null, 2)}\n`);
rmSync(TEMP_ROOT, { force: true, recursive: true });
console.log(`generated ${libraries.length} phone libraries: ${libraries.map(item => `${item.release}=${item.version}`).join(' ')}`);
