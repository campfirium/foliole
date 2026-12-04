// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'), app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir, app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { buildFtsSearchQueryPlan } from '../../lib/core/database/ftsSearchQuery.js';
import { initializeDatabaseConnection } from '../../lib/core/database/index.js';
import { loadNodeBodyResolution } from '../../lib/core/database/nodeBodyResolution.js';
import { applyParentContentChange } from '../../lib/core/database/parentContentMutation.js';
import { createDefaultReadwiseReaderConfig } from '../../lib/core/import/readwiseReaderSettings.js';
import {
  stableReadwiseAnnotationNodeId,
  type PreparedReadwiseApiDocument
} from '../../lib/core/readwise/readwiseApiImport.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDesktopDeviceProfileFixture } from '../database/deviceIdentityTestSupport.js';
import { searchReadwiseExternalDocuments } from '../database/externalSearchIndex.testSupport.js';
import {
  loadReadwiseExternalSearchBrowseEntries,
  loadReadwiseExternalSearchFolders,
  loadReadwiseExternalSearchPreview
} from '../database/readwiseManagedExternalDocuments.js';
import { ensureReadwiseSourceModeInitialized } from '../database/readwiseSourceMode.js';

import { materializeReadwiseApiDocument } from './readwiseApiMaterialization.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-readwise-api-materialization-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabaseConnection(openDatabaseConnection());
  initializeDesktopDeviceProfileFixture('desktop-test');
  ensureReadwiseSourceModeInitialized();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it.each([false, true])('preserves owned local edits and distinct annotations with retired cache absent=%s', async (absent) => {
  if (absent) openDatabaseConnection().sqlite.exec('DROP TABLE content_blob_data');
  const config = createDefaultReadwiseReaderConfig();
  const first = documentFixture([{ content: 'Repeated excerpt', remoteId: 'highlight-1' }]);
  expect(materializeReadwiseApiDocument({ config, connectionRef: 'connection', destination: 'inbox', document: first }))
    .toMatchObject({ annotationCount: 1, status: 'imported' });

  const driver = openDatabaseConnection().driver;
  const source = driver.queryOne<{ latest_node_id: string }>(
    "SELECT latest_node_id FROM import_sources WHERE remote_document_id = 'document-1'"
  )!;
  const row = driver.queryOne<{ content: string; title: string }>(
    'SELECT content, title FROM nodes WHERE id = ?', [source.latest_node_id]
  )!;
  const resolved = loadNodeBodyResolution(driver, source.latest_node_id);
  if (!resolved) throw new Error('import_body_missing');
  applyParentContentChange({
    driver, nextContent: `${resolved.content}\n\nLocal edit`, nodeId: source.latest_node_id,
    previousContent: resolved.content, title: row.title, updatedAt: '2026-09-07T01:00:00.000Z'
  });

  const second = documentFixture([
    { content: 'Repeated excerpt', remoteId: 'highlight-1' },
    { content: 'Repeated excerpt', remoteId: 'highlight-2' }
  ], '# Replaced remote body');
  expect(materializeReadwiseApiDocument({ config, connectionRef: 'connection', destination: 'inbox', document: second }))
    .toMatchObject({ annotationCount: 1, status: 'imported' });

  const body = loadNodeBodyResolution(driver, source.latest_node_id);
  expect(body).toMatchObject({ content: `${resolved.content}\n\nLocal edit` });
  const importState = driver.queryOne<{ remote_import_state_json: string }>(
    'SELECT remote_import_state_json FROM import_sources WHERE latest_node_id = ?', [source.latest_node_id]
  );
  expect(JSON.parse(importState?.remote_import_state_json ?? '{}').sourceUpdate).toBeNull();
  expect(driver.queryOne<{ count: number }>(
    'SELECT COUNT(*) count FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [source.latest_node_id]
  )).toEqual({ count: 2 });

  materializeReadwiseApiDocument({ config, connectionRef: 'connection', destination: 'inbox', document: second });
  expect(driver.queryOne<{ count: number }>(
    'SELECT COUNT(*) count FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [source.latest_node_id]
  )).toEqual({ count: 2 });
});

it('keeps deleted topics blocked instead of reviving them', () => {
  const config = createDefaultReadwiseReaderConfig();
  const document = documentFixture([{ content: 'Excerpt', remoteId: 'highlight-1' }]);
  materializeReadwiseApiDocument({ config, connectionRef: 'connection', destination: 'inbox', document });
  const driver = openDatabaseConnection().driver;
  const source = driver.queryOne<{ latest_node_id: string }>(
    "SELECT latest_node_id FROM import_sources WHERE remote_document_id = 'document-1'"
  )!;
  driver.execute('UPDATE nodes SET deleted_at = ? WHERE id = ?', ['2026-09-07T02:00:00.000Z', source.latest_node_id]);

  expect(materializeReadwiseApiDocument({ config, connectionRef: 'connection', destination: 'inbox', document }))
    .toMatchObject({ status: 'blocked' });
  expect(driver.queryOne<{ count: number }>(
    'SELECT COUNT(*) count FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [source.latest_node_id]
  )).toEqual({ count: 1 });
  const state = driver.queryOne<{ remote_import_state_json: string }>(
    "SELECT remote_import_state_json FROM import_sources WHERE remote_document_id = 'document-1'"
  );
  expect(JSON.parse(state?.remote_import_state_json ?? '{}').documentBlockedAt).toBeTruthy();
});

it('keeps a deleted annotation child blocked while appending a different remote identity', () => {
  const config = createDefaultReadwiseReaderConfig();
  materializeReadwiseApiDocument({
    config, connectionRef: 'connection', destination: 'inbox', document: documentFixture([{ content: 'Excerpt', remoteId: 'highlight-1' }])
  });
  const driver = openDatabaseConnection().driver;
  const childId = stableReadwiseAnnotationNodeId('connection', 'highlight-1');
  driver.execute('UPDATE nodes SET deleted_at = ? WHERE id = ?', ['2026-09-07T02:00:00.000Z', childId]);

  const result = materializeReadwiseApiDocument({
    config,
    connectionRef: 'connection',
    destination: 'inbox',
    document: documentFixture([
      { content: 'Excerpt', remoteId: 'highlight-1' },
      { content: 'Excerpt', remoteId: 'highlight-2' }
    ])
  });
  expect(result).toMatchObject({ annotationCount: 1, status: 'imported' });
  expect(driver.queryOne<{ count: number }>(
    'SELECT COUNT(*) count FROM nodes WHERE id = ? AND deleted_at IS NULL', [childId]
  )).toEqual({ count: 0 });
  const state = driver.queryOne<{ remote_import_state_json: string }>(
    "SELECT remote_import_state_json FROM import_sources WHERE remote_document_id = 'document-1'"
  );
  const annotations = JSON.parse(state?.remote_import_state_json ?? '{}').annotations;
  expect(annotations.find((item: { remoteId: string }) => item.remoteId === 'highlight-1').blockedAt).toBeTruthy();
});

it('adopts an untracked deterministic annotation tombstone without attempting to insert it again', () => {
  const config = createDefaultReadwiseReaderConfig();
  const driver = openDatabaseConnection().driver;
  const childId = stableReadwiseAnnotationNodeId('connection', 'highlight-1');
  driver.execute(
    `INSERT INTO nodes (id,parent_id,kind,title,content,created_at,updated_at,deleted_at)
     VALUES (?,NULL,'topic','Deleted','Excerpt','2026-09-06T00:00:00.000Z',
       '2026-09-07T02:00:00.000Z','2026-09-07T02:00:00.000Z')`,
    [childId]
  );

  expect(materializeReadwiseApiDocument({
    config, connectionRef: 'connection', destination: 'inbox',
    document: documentFixture([{ content: 'Excerpt', remoteId: 'highlight-1' }])
  })).toMatchObject({ annotationCount: 0, status: 'imported' });
  expect(driver.queryOne<{ deleted_at: string | null }>('SELECT deleted_at FROM nodes WHERE id = ?', [childId]))
    .toEqual({ deleted_at: '2026-09-07T02:00:00.000Z' });
  const state = driver.queryOne<{ remote_import_state_json: string }>(
    "SELECT remote_import_state_json FROM import_sources WHERE remote_document_id = 'document-1'"
  );
  const annotations = JSON.parse(state?.remote_import_state_json ?? '{}').annotations;
  expect(annotations).toEqual([expect.objectContaining({ blockedAt: expect.any(String), remoteId: 'highlight-1' })]);
});

it('records unavailable bodies without creating an empty Topic', () => {
  const config = createDefaultReadwiseReaderConfig();
  const result = materializeReadwiseApiDocument({
    config, connectionRef: 'connection', destination: 'inbox', document: documentFixture([], '')
  });
  expect(result.status).toBe('degraded');
  const driver = openDatabaseConnection().driver;
  expect(driver.queryOne<{ count: number }>('SELECT COUNT(*) count FROM nodes')).toEqual({ count: 0 });
  const source = driver.queryOne<{ latest_node_id: string | null; remote_import_state_json: string }>(
    "SELECT latest_node_id, remote_import_state_json FROM import_sources WHERE remote_document_id = 'document-1'"
  );
  expect(source?.latest_node_id).toBeNull();
  expect(JSON.parse(source?.remote_import_state_json ?? '{}').bodyState).toBe('unavailable');
});

it('stores API External documents as remote references and suppresses them after Inbox adoption', () => {
  const config = createDefaultReadwiseReaderConfig();
  const document = documentFixture([], 'Searchable remote body');
  document.metadata.readerUrl = 'https://readwise.io/reader/read/01';
  document.metadata.sourceUrl = 'https://example.com/source';

  expect(materializeReadwiseApiDocument({ config, connectionRef: 'connection', destination: 'external', document }))
    .toMatchObject({ status: 'external_pending' });
  const folder = loadReadwiseExternalSearchFolders()[0]!;
  const entry = loadReadwiseExternalSearchBrowseEntries(folder.id)[0]!;
  if (!entry.document_id) throw new Error('Expected Readwise External document id');
  expect(entry).toMatchObject({
    document_id: expect.stringMatching(/^readwise-remote:/),
    folder_path: 'Readwise',
    reference: {
      kind: 'readwise_remote',
      reader_url: 'https://readwise.io/reader/read/01',
      source_url: 'https://example.com/source'
    }
  });
  expect('absolute_path' in entry).toBe(false);
  expect(loadReadwiseExternalSearchPreview(entry.document_id)).toMatchObject({
    content: 'Searchable remote body', reference: { kind: 'readwise_remote' }
  });
  expect(searchReadwiseExternalDocuments(buildFtsSearchQueryPlan('searchable'))[0])
    .toMatchObject({ id: `readwise-document:${entry.document_id}` });

  expect(materializeReadwiseApiDocument({ config, connectionRef: 'connection', destination: 'inbox', document }))
    .toMatchObject({ status: 'imported' });
  expect(loadReadwiseExternalSearchBrowseEntries(folder.id)).toEqual([]);
  expect(searchReadwiseExternalDocuments(buildFtsSearchQueryPlan('searchable'))).toEqual([]);
  expect(openDatabaseConnection().driver.queryOne<{ count: number }>(
    "SELECT COUNT(*) count FROM import_sources WHERE remote_provider = 'readwise' AND remote_document_id = 'document-1'"
  )).toEqual({ count: 1 });
});

function documentFixture(
  annotations: Array<{ content: string; remoteId: string }>,
  body = 'Before Repeated excerpt after.'
): PreparedReadwiseApiDocument {
  return {
    annotations: annotations.map((annotation) => ({
      content: annotation.content, contentHash: annotation.remoteId, kind: 'highlight',
      locatorText: annotation.content, parentRemoteId: 'document-1', remoteId: annotation.remoteId,
      updatedAt: '2026-09-07T00:00:00.000Z'
    })),
    body, category: 'article', coverImageUrl: null, degradedReason: null, id: 'document-1',
    metadata: { author: null, category: 'article', readerUrl: null, sourceUrl: null, title: 'Remote title' },
    title: 'Remote title', unmatchedAnnotationCount: 0, updatedAt: '2026-09-07T00:00:00.000Z'
  };
}
