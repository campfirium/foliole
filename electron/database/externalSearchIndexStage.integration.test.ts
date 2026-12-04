// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { enqueueExternalSearchBackfill, isExternalSearchIndexCurrent } from '../../lib/core/database/externalSearchIndex.js';
import {
  addExternal, addOpened, addRemoved, AT, externalSearchHost, indexedSources, queuedSources,
  type ExternalSearchHost
} from '../../lib/core/database/externalSearchQueue.testSupport.js';
import {
  claimSearchIndexInvalidations, completeInvalidations, processSearchIndexInvalidations, readSearchIndexInvalidationBacklog
} from '../../lib/core/database/searchIndexInvalidations.js';
import { retireSearchPendingThrough } from '../../lib/core/database/searchPendingState.js';
import { hasActiveWorkspaceSearchInvalidations } from '../../lib/core/database/workspaceSearchSourceState.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { indexQueuedExternalSources } from './externalSearchIndexStage.js';

let directory: string;
let host: ExternalSearchHost;

beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'foliole-external-index-'));
  host = externalSearchHost();
});
afterEach(() => {
  host.sqlite.close();
  rmSync(directory, { force: true, recursive: true });
});

const connection = () => ({ driver: createBetterSqlite3Driver(host.sqlite), sqlite: host.sqlite });

function runRound(tokenizer: 'trigram' | 'unicode61' = 'unicode61') {
  const { driver } = connection();
  const rows = claimSearchIndexInvalidations(driver);
  const failures = indexQueuedExternalSources(connection(), rows, tokenizer);
  const failed = new Set(failures.map((failure) => failure.id));
  completeInvalidations(driver, rows.map((row) => row.id).filter((id) => !failed.has(id)));
  return failures;
}

function attachSearchMetadata() {
  host.sqlite.exec(`CREATE TABLE IF NOT EXISTS search.search_metadata
    (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL)`);
}

it.each(['', null, '﻿中😀\0文'.repeat(60000)])('indexes whole source bodies for every kind (%#)', (body) => {
  attachSearchMetadata();
  const file = path.join(directory, 'Opened note.md');
  writeFileSync(file, body ?? 'Opened body');
  addExternal(host, 'document', body ?? '');
  addRemoved(host, 'source.md', body);
  addOpened(host, file);
  expect(runRound()).toEqual([]);
  expect(indexedSources(host)).toMatchObject([
    { kind: 'external', key: 'document', title: 'Document', heading: 'Original title', content: body ?? '', metadata: null },
    { kind: 'opened', key: file, title: 'Opened note', content: body ?? 'Opened body' },
    { kind: 'removed', key: 'rule:source.md', title: 'Removed title', content: body ?? 'Preview text' }
  ]);
  expect(queuedSources(host)).toEqual([]);
});

it('replaces and removes one entry by its mapped row, leaving the old synchronous index alone', () => {
  attachSearchMetadata();
  addExternal(host);
  addExternal(host, 'other', 'Other body');
  runRound();
  host.sqlite.exec("UPDATE external_documents SET content = 'Replacement' WHERE document_id = 'document'");
  runRound();
  expect(host.sqlite.prepare("SELECT m.source_key FROM search.external_search s JOIN search.external_search_map m ON m.row_id = s.rowid WHERE external_search MATCH 'replacement'").pluck().all())
    .toEqual(['document']);
  expect(indexedSources(host)).toHaveLength(2);
  host.sqlite.exec("DELETE FROM external_documents WHERE document_id = 'document'");
  runRound();
  expect(indexedSources(host).map((row) => row.key)).toEqual(['other']);
  expect(host.sqlite.prepare('SELECT count(*) FROM search.external_search').pluck().get()).toBe(1);
});

it('keeps the rest of a round when one opened file cannot be read, and drops files that are gone', () => {
  attachSearchMetadata();
  const unreadable = path.join(directory, 'folder.md');
  mkdirSync(unreadable);
  addExternal(host);
  addOpened(host, unreadable);
  addOpened(host, path.join(directory, 'gone.md'));
  const failures = runRound();
  expect(failures).toHaveLength(1);
  expect(failures[0]?.message).toContain('EISDIR');
  expect(indexedSources(host).map((row) => row.key)).toEqual(['document']);
  expect(queuedSources(host).map((row) => row.target)).toEqual([unreadable]);
});

it('rebuilds only the external tables when the tokenizer changes', () => {
  attachSearchMetadata();
  host.sqlite.exec("CREATE TABLE search.node_search (marker TEXT); INSERT INTO search.node_search VALUES ('node')");
  addExternal(host, 'document', '外部资料内容');
  runRound();
  expect(isExternalSearchIndexCurrent(connection(), 'trigram')).toBe(false);
  enqueueExternalSearchBackfill(connection().driver, AT);
  runRound('trigram');
  expect(host.sqlite.prepare("SELECT count(*) FROM search.external_search WHERE external_search MATCH '资料内'").pluck().get()).toBe(1);
  expect(host.sqlite.prepare('SELECT marker FROM search.node_search').pluck().get()).toBe('node');
  expect(isExternalSearchIndexCurrent(connection(), 'trigram')).toBe(true);
});

it('queues every stored source once for a backfill', () => {
  const file = path.join(directory, 'note.md');
  addExternal(host);
  addRemoved(host);
  addOpened(host, file);
  enqueueExternalSearchBackfill(connection().driver, AT);
  expect(queuedSources(host).map((row) => `${row.type}:${row.target}`)).toEqual([
    'stored_source_external:document', `stored_source_opened:${file}`, 'stored_source_removed:rule:source.md'
  ]);
});

it('gives workspace edits their own claim budget and keeps external work out of workspace bookkeeping', () => {
  const { driver } = connection();
  for (let index = 0; index < 5; index += 1) addExternal(host, `document-${index}`);
  expect(hasActiveWorkspaceSearchInvalidations(driver)).toBe(false);
  expect(processSearchIndexInvalidations(driver)).toEqual({ failed: 0, processed: 0 });
  driver.execute(`INSERT INTO search_index_invalidations (invalidation_type, target_id, status, created_at, updated_at)
    VALUES ('node_workspace', 'node', 'running', ?, ?)`, ['2099-01-01', '2099-01-01']);
  expect(readSearchIndexInvalidationBacklog(driver, 'workspace').total_count).toBe(1);
  const claimed = claimSearchIndexInvalidations(driver, 2);
  expect(claimed.map((row) => row.invalidation_type))
    .toEqual(['node_workspace', 'stored_source_external', 'stored_source_external']);
  retireSearchPendingThrough(driver, Number.MAX_SAFE_INTEGER);
  expect(queuedSources(host)).toHaveLength(5);
});

it('keeps a newer dirty generation when an older round completes', () => {
  attachSearchMetadata();
  const { driver } = connection();
  addExternal(host);
  const claimed = claimSearchIndexInvalidations(driver);
  indexQueuedExternalSources(connection(), claimed, 'unicode61');
  host.sqlite.exec("UPDATE external_documents SET title = 'Newer title'");
  completeInvalidations(driver, claimed.map((row) => row.id));
  expect(queuedSources(host).map((row) => row.target)).toEqual(['document']);
  runRound();
  expect(indexedSources(host)).toMatchObject([{ heading: 'Newer title' }]);
});

it('finds a removed source by its queued key through an index', () => {
  const plan = host.sqlite.prepare(`EXPLAIN QUERY PLAN SELECT 1 FROM keep_import_items i
    WHERE i.rule_id || ':' || i.source_path = ?`).all('rule:source.md') as Array<{ detail: string }>;
  expect(plan.map((row) => row.detail).join(' ')).toContain('idx_keep_import_items_search_key');
});
