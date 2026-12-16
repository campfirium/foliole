// @vitest-environment node

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-batch-image-tests';

vi.mock('electron', () => ({ app: { getPath: () => mockedAppDataDir } }));
vi.mock('../ipc/workspaceContentChangedEvents.js', () => ({ notifyWorkspaceContentChanged: vi.fn() }));
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { buildNodeBodyContentSql } from '../../lib/core/database/nodeBodySql.js';
import { serializeNodeResourceReferences } from '../../lib/core/database/nodeResourceReferences.js';
import { closeDatabaseConnection, openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { persistAttachmentFile } from '../database/importPipelineAttachments.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertNodeSnapshot } from '../database/nodeMutations.js';
import { flushNodeSyncVersion } from '../database/nodeSyncVersions.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';

import { applyAttachmentImageCompression } from './attachmentBatchImageCompress.js';
import { resolveAttachmentStoragePath } from './resourceResolver.js';

const hashOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(400, 7)]);
const JPEG = Buffer.concat([Buffer.from('ffd8ffe000104a46494600', 'hex'), Buffer.alloc(40, 1)]);
const OLD_KEY = `${hashOf(PNG)}.png`;
const NEW_KEY = `${hashOf(JPEG)}.jpg`;

let tempRoot = '';

function seedTopic(id: string, deletedAt: string | null = null) {
  upsertNodeSnapshot({ nodeId: id, parentNodeId: null, kind: 'topic', title: `Topic ${id}`,
    content: `Before.\n\n![diagram](asset://${OLD_KEY})\n\nTarget sentence.`, position: 0, anchorLink: null, reveal: null,
    isTitleManual: true, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' });
  openDatabaseConnection().driver.execute('UPDATE nodes SET resource_references = ?, deleted_at = ? WHERE id = ?', [
    serializeNodeResourceReferences([{ storage_key: OLD_KEY, role: 'image', original_name: 'Diagram.png' }]), deletedAt, id
  ]);
  flushNodeSyncVersion(id);
}

function topic(id: string) {
  return openDatabaseConnection().driver.queryOne<{ content: string; resource_references: string }>(
    `SELECT n.resource_references, ${buildNodeBodyContentSql()} AS content FROM nodes n
     LEFT JOIN content_blob_data cbd ON cbd.hash = n.body_blob_hash WHERE n.id = ?`, [id])!;
}

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-batch-image-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  persistAttachmentFile(resolveAttachmentStoragePath(hashOf(PNG), undefined, 'image/png'), PNG);
  seedTopic('live');
  seedTopic('old', '2026-12-02T00:00:00.000Z');
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('points every topic, Trash included, at the smaller image, keeps its name, saves the original and frees the old file', async () => {
  const result = await applyAttachmentImageCompression({ bytes: JPEG, originalFolder: 'en', storageKey: OLD_KEY });

  expect(result).toMatchObject({ status: 'applied', storage_key: NEW_KEY });
  for (const id of ['live', 'old']) {
    expect(topic(id).content).toBe(`Before.\n\n![diagram](asset://${NEW_KEY})\n\nTarget sentence.`);
    expect(JSON.parse(topic(id).resource_references)).toEqual([{ storage_key: NEW_KEY, role: 'image', original_name: 'Diagram.jpg' }]);
  }
  const originalPath = (result as { original_path: string }).original_path;
  expect(path.basename(originalPath)).toBe('Diagram.png');
  expect(await fs.readFile(originalPath)).toEqual(PNG);
  await expect(fs.stat(resolveAttachmentStoragePath(hashOf(PNG), undefined, 'image/png'))).rejects.toThrow();
  expect(vi.mocked(notifyWorkspaceContentChanged)).toHaveBeenCalledWith(null, { workspaceScope: { kind: 'nodes', nodeIds: ['live', 'old'] } });
});

it('leaves the image alone while a topic showing it is open for editing', async () => {
  await runWithDatabaseConnectionOwner(() => openDatabaseConnection().driver.execute(
    'INSERT INTO node_version_local_holds VALUES (?, ?, ?, ?)', ['editor', 'live', 'v1', 'now']));
  expect(await applyAttachmentImageCompression({ bytes: JPEG, originalFolder: 'en', storageKey: OLD_KEY })).toEqual({ status: 'editing' });
  expect(topic('live').content).toContain(OLD_KEY);
  expect(await fs.readFile(resolveAttachmentStoragePath(hashOf(PNG), undefined, 'image/png'))).toEqual(PNG);
});
