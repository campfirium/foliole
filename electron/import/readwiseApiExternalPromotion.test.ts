// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));
vi.mock('../database/readwiseHostAssignment.js', () => ({
  canCurrentHostRunReadwise: () => true
}));
vi.mock('../database/readwiseRemoteIdentity.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../database/readwiseRemoteIdentity.js')>()),
  loadReadwiseRemoteSource: () => ({
    connectionRef: 'connection', createdAt: 'created', updatedAt: 'updated', version: 1
  })
}));
vi.mock('./readwiseApiConnectionState.js', () => ({
  loadStoredReadwiseHostSettings: () => ({
    apiConnection: { secretRef: 'readwise-api-00000000-0000-4000-8000-000000000001.bin', state: 'connected' },
    readwiseSourceMode: 'api'
  })
}));
vi.mock('./readwiseApiSecret.js', () => ({ readReadwiseApiSecret: () => 'SECRET' }));

import { initializeDatabaseConnection } from '../../lib/core/database/index.js';
import { createDefaultImportManagerSettings } from '../../lib/core/import/importManagerSettings.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDesktopDeviceProfileFixture } from '../database/deviceIdentityTestSupport.js';
import { loadReadwiseApiExternalDocumentState } from '../database/readwiseApiExternalDocuments.js';
import { ensureReadwiseSourceModeInitialized } from '../database/readwiseSourceMode.js';

import { promoteReadwiseApiExternalDocument } from './readwiseApiExternalPromotion.js';
import { runReadwiseApiImport } from './readwiseApiImportRun.js';
import { readerDocument, response } from './readwiseApiImportRun.testSupport.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-readwise-api-promotion-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabaseConnection(openDatabaseConnection());
  initializeDesktopDeviceProfileFixture('desktop-test');
  ensureReadwiseSourceModeInitialized();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('imports an External document after sync has dropped its download, with its own highlights', async () => {
  await syncAsExternal();
  const fetchImpl = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname.includes('/v2/export/')) {
      return response([
        { external_id: 'plain', source: 'reader', highlights: [{ external_id: 'own', text: 'body' }] },
        { external_id: 'other', source: 'reader', highlights: [{ external_id: 'foreign', text: 'plain' }] }
      ]);
    }
    return response([readerDocument('plain', 'article')]);
  });

  const result = await promoteReadwiseApiExternalDocument(externalDocumentId(), {
    fetchImpl: fetchImpl as typeof fetch, minIntervalMs: 0
  });

  expect(result?.result_status).toBe('imported');
  expect(loadReadwiseApiExternalDocumentState('connection', 'plain')?.is_present).toBe(0);
  const highlights = openDatabaseConnection().driver.queryAll<{ content: string }>(
    'SELECT content FROM nodes WHERE parent_id = ?', [result?.node_id ?? '']);
  expect(highlights.map((node) => node.content)).toEqual(['body']);
});

it('keeps the External document when Readwise no longer has the source', async () => {
  await syncAsExternal();
  const fetchImpl = vi.fn(async () => response([]));

  await expect(promoteReadwiseApiExternalDocument(externalDocumentId(), {
    fetchImpl: fetchImpl as typeof fetch, minIntervalMs: 0
  })).rejects.toThrow('readwise_import_source_missing');
  expect(loadReadwiseApiExternalDocumentState('connection', 'plain')?.is_present).toBe(1);
});

function externalDocumentId() {
  return openDatabaseConnection().driver.queryOne<{ document_id: string }>(
    "SELECT document_id FROM external_documents WHERE reference_kind = 'readwise_remote' AND is_present = 1"
  )!.document_id;
}

async function syncAsExternal() {
  const value = createDefaultImportManagerSettings();
  const fetchImpl = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname.includes('/v2/export/')) return response([]);
    if (url.searchParams.get('category') === 'article') {
      return response([readerDocument('plain', 'article', false)]);
    }
    if (url.searchParams.has('category')) return response([]);
    return response([readerDocument('plain', 'article')]);
  });
  await runReadwiseApiImport({
    dependencies: { fetchImpl: fetchImpl as typeof fetch, minIntervalMs: 0 },
    settings: {
      ...value,
      readwiseAutoImportPolicy: {
        ...value.readwiseAutoImportPolicy,
        articleWithoutHighlights: 'external'
      },
      readwiseSourceMode: 'api'
    }
  });
}
