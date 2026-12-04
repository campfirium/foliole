// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let stateRoot = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(stateRoot, 'cache'),
    app_config_dir: path.join(stateRoot, 'config'),
    app_data_dir: stateRoot,
    app_log_dir: path.join(stateRoot, 'logs')
  })
}));

import { hasLandedImportEvidence, resolveExistingImportTarget } from '../../lib/core/database/importPipelineExistingTarget.js';
import { DATABASE_SCHEMA_VERSION, initializeDatabaseSchema } from '../../lib/core/database/migrations.js';
import { loadNodeSourceDetails } from '../../lib/core/database/nodeSourceDetails.js';
import type { PreparedImportRecord } from '../../lib/core/import/contract.js';
import { resolveRemoteImageSourceOriginWithDriver } from '../attachments/remoteImageSourceContext.js';
import { saveImportManagerSettings } from '../import/importManagerSettings.js';
import { clearReadwiseTracking } from '../import/readwiseImportCleanupTracking.js';

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { readSchemaShape } from './localDerivedIndexMigration.testSupport.js';
import { initializeDatabase } from './migrate.js';

const TABLES = ['import_runs', 'import_sources', 'keep_import_items', 'keep_import_item_cache', 'stored_import_locators'];
const AT = '2026-12-04T00:00:00.000Z';

beforeEach(async () => {
  stateRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-import-lookup-'));
  initializeDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  closeDatabaseConnection();
  await fs.rm(stateRoot, { recursive: true, force: true });
});

/** Plan steps that walk a whole import table; aliases are resolved from the statement itself. */
function fullScans(sql: string) {
  const sqlite = openDatabaseConnection().sqlite;
  const names = new Set(TABLES);
  for (const table of TABLES) {
    for (const match of sql.matchAll(new RegExp(`\\b${table}\\s+(?:AS\\s+)?([a-z]+)\\b`, 'gu'))) names.add(match[1]!);
  }
  const params = Array.from({ length: (sql.match(/\?/gu) ?? []).length }, () => 'x');
  const plan = sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as { detail: string }[];
  return plan.map((step) => step.detail)
    .filter((detail) => detail.startsWith('SCAN ') && names.has(detail.split(' ')[1]!));
}

function recordStatements(run: () => void) {
  const sqlite = openDatabaseConnection().sqlite;
  const original = sqlite.prepare.bind(sqlite);
  const seen = new Set<string>();
  const spy = vi.spyOn(sqlite, 'prepare').mockImplementation(((sql: string) => {
    seen.add(sql);
    return original(sql);
  }) as typeof sqlite.prepare);
  run();
  spy.mockRestore();
  return [...seen].filter((sql) => TABLES.some((table) => sql.includes(table)));
}

function scanningStatements(statements: string[]) {
  return statements.map((sql) => ({ scans: fullScans(sql), sql: sql.replace(/\s+/gu, ' ') }))
    .filter((entry) => entry.scans.length > 0);
}

it('looks up import history by node and by source without reading every import record', () => {
  const sqlite = openDatabaseConnection().sqlite;
  sqlite.prepare(`INSERT INTO nodes (id, title, content, created_at, updated_at) VALUES ('node', 'Node', '', ?, ?)`)
    .run(AT, AT);
  const statements = recordStatements(() => {
    const { driver } = openDatabaseConnection();
    const prepared = { contentFingerprint: 'content', sourceFingerprint: 'source' } as PreparedImportRecord;
    resolveExistingImportTarget(driver, prepared);
    hasLandedImportEvidence(driver, 'node', prepared);
    loadNodeSourceDetails(driver, 'node');
    resolveRemoteImageSourceOriginWithDriver(driver, 'node');
  });
  expect(statements.filter((sql) => sql.includes('import_runs')).length).toBeGreaterThanOrEqual(4);
  expect(scanningStatements(statements)).toEqual([]);
});

it('keeps stored import locators current for one node without reading every locator', () => {
  const triggers = openDatabaseConnection().sqlite
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name IN ('stored_import_nodes_delete', 'stored_import_nodes_update')")
    .pluck().all() as string[];
  expect(triggers).toHaveLength(2);
  const bodies = triggers.map((sql) => /\bBEGIN\b([\s\S]*?);?\s*END$/u.exec(sql)![1]!.replace(/\b(?:old|new)\.\w+/gu, '?'));
  expect(scanningStatements(bodies)).toEqual([]);
});

it('upgrades a 210 library to the indexes a new library gets, keeping its import records', () => {
  const sqlite = openDatabaseConnection().sqlite;
  const fresh = readSchemaShape(sqlite);
  sqlite.prepare(`INSERT INTO import_runs (id, source_fingerprint, provider, source_kind, source_name, source_locator,
    content_fingerprint, duplicate_semantic, result_status, node_id, imported_at)
    VALUES ('run', 'source', 'p', 'markdown', 'n', 'l', 'content', 'new', 'imported', 'node', ?)`).run(AT);
  sqlite.exec(`DROP INDEX idx_import_runs_node; DROP INDEX idx_import_runs_source_content;
    DROP INDEX idx_import_sources_latest_node; DROP INDEX idx_stored_import_node; PRAGMA user_version = 210`);
  initializeDatabaseSchema(sqlite);
  expect(sqlite.pragma('user_version', { simple: true })).toBe(DATABASE_SCHEMA_VERSION);
  expect(readSchemaShape(sqlite)).toEqual(fresh);
  expect(sqlite.prepare('SELECT id FROM import_runs').pluck().all()).toEqual(['run']);
});

it('clears Readwise tracking node by node without reading whole import tables', () => {
  saveImportManagerSettings({
    readwiseRootPath: path.join(stateRoot, 'readwise'),
    readwiseSources: [{
      highlightMode: 'split', highlightPath: '', id: 'readwise-rule',
      keepState: 'enabled', kind: 'articles', primaryPath: path.join(stateRoot, 'readwise')
    }]
  });
  const statements = recordStatements(() => clearReadwiseTracking({ deletedNodeIds: ['gone'], detachedNodeIds: ['kept'] }))
    .filter((sql) => sql.startsWith('DELETE'));
  expect(statements).toHaveLength(6);
  expect(scanningStatements(statements)).toEqual([]);
});
