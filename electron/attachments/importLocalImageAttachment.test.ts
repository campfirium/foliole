// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-image-attachment-import-tests';
let mockedDocumentsDir = '/tmp/foliole-image-attachment-import-documents';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    documents_dir: mockedDocumentsDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { loadAttachmentResourceDescription } from '../database/attachmentResourceDescription.js';
import { listAttachmentNodeLinks, listNodeAttachments } from '../database/attachments.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { importLocalImageAttachment } from './importLocalImageAttachment.js';
import { countResourceReferences, createPngBytes, hashBytes, seedNode } from './importLocalImageAttachment.testSupport.js';
import { resolveAttachmentStoragePath } from './resourceResolver.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-image-attachment-import-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  mockedDocumentsDir = path.join(tempRoot, 'Documents');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('prepares a local png without changing its target node', async () => {
  seedNode('node-1');
  const sourcePath = path.join(tempRoot, 'cover.png');
  const imageBytes = createPngBytes();

  await fs.writeFile(sourcePath, imageBytes);

  await expect(importLocalImageAttachment('node-1', sourcePath)).resolves.toEqual({
    status: 'imported',
    attachment_id: hashBytes(imageBytes),
    attachment_record: 'created',
    created_at: expect.any(String),
    hash: hashBytes(imageBytes),
    intrinsic_size: { height: 1, width: 1 },
    mime_type: 'image/png',
    original_name: 'cover.png',
    size_bytes: imageBytes.byteLength,
    storage_key: `${hashBytes(imageBytes)}.png`,
    stored_file: 'created'
  });

  expect(listNodeAttachments('node-1')).toEqual([]);
  expect(openDatabaseConnection().sqlite.prepare('SELECT count(*) FROM node_sync_versions').pluck().get()).toBe(0);

  await expect(
    fs.readFile(resolveAttachmentStoragePath(hashBytes(imageBytes), path.join(mockedDocumentsDir, 'Foliole', 'Assets'), 'image/png'))
  ).resolves.toEqual(imageBytes);
  await expect(fs.access(path.join(mockedDocumentsDir, 'Foliole', 'Assets', hashBytes(imageBytes)))).rejects.toThrow();
  expect(await loadAttachmentResourceDescription(`${hashBytes(imageBytes)}.png`)).toEqual({
    attachmentId: hashBytes(imageBytes),
    contentHash: hashBytes(imageBytes),
    storageKey: `${hashBytes(imageBytes)}.png`,
    mimeType: 'image/png',
    availability: 'local',
    libraryScope: expect.any(String)
  });

});

it('reuses the same stored file across nodes and the resource reference for identical repeated imports', async () => {
  seedNode('node-1');
  seedNode('node-2');
  const sharedBytes = createPngBytes();
  const firstSourcePath = path.join(tempRoot, 'first.png');
  const secondSourcePath = path.join(tempRoot, 'second.png');

  await fs.writeFile(firstSourcePath, sharedBytes);
  await fs.writeFile(secondSourcePath, sharedBytes);

  const firstResult = await importLocalImageAttachment('node-1', firstSourcePath);
  const secondResult = await importLocalImageAttachment('node-2', secondSourcePath);

  expect(firstResult).toMatchObject({
    status: 'imported',
    attachment_record: 'created',
    stored_file: 'created'
  });
  expect(secondResult).toMatchObject({
    status: 'imported',
    attachment_id: (firstResult as { attachment_id: string }).attachment_id,
    attachment_record: 'reused',
    stored_file: 'reused'
  });

  await expect(importLocalImageAttachment('node-2', secondSourcePath)).resolves.toMatchObject({
    status: 'imported', attachment_record: 'reused', stored_file: 'reused'
  });
  expect(await fs.readdir(path.join(mockedDocumentsDir, 'Foliole', 'Assets'))).toEqual([`${hashBytes(sharedBytes)}.png`]);

  expect(countResourceReferences()).toBe(0);
  expect(await loadAttachmentResourceDescription(`${hashBytes(sharedBytes)}.png`)).toMatchObject({
    attachmentId: (firstResult as { attachment_id: string }).attachment_id,
    contentHash: (firstResult as { attachment_id: string }).attachment_id,
    storageKey: `${(firstResult as { attachment_id: string }).attachment_id}.png`,
    availability: 'local'
  });
  expect(listAttachmentNodeLinks(hashBytes(sharedBytes))).toEqual([]);
});

it('uses JPEG bytes as truth when the source file is named png', async () => {
  seedNode('node-1');
  const sourcePath = path.join(tempRoot, 'misleading.png');
  const imageBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const hash = hashBytes(imageBytes);
  await fs.writeFile(sourcePath, imageBytes);

  await expect(importLocalImageAttachment('node-1', sourcePath)).resolves.toMatchObject({
    attachment_id: hash, hash, mime_type: 'image/jpeg', storage_key: `${hash}.jpg`, status: 'imported'
  });
  await expect(fs.readFile(resolveAttachmentStoragePath(
    hash, path.join(mockedDocumentsDir, 'Foliole', 'Assets'), 'image/jpeg'
  ))).resolves.toEqual(imageBytes);
  await expect(fs.access(path.join(mockedDocumentsDir, 'Foliole', 'Assets', `${hash}.png`))).rejects.toThrow();
  expect(await loadAttachmentResourceDescription(`${hash}.jpg`)).toMatchObject({
    attachmentId: hash, contentHash: hash, mimeType: 'image/jpeg', storageKey: `${hash}.jpg`
  });
});

it('rejects files whose bytes do not match the declared image type', async () => {
  seedNode('node-1');
  const sourcePath = path.join(tempRoot, 'cover.png');

  await fs.writeFile(sourcePath, Buffer.from('<html>not an image</html>'));

  await expect(importLocalImageAttachment('node-1', sourcePath)).resolves.toEqual({
    status: 'error',
    error_code: 'unsupported_format',
    message: 'Only valid png, jpg, webp, gif, avif, bmp, and svg image bytes are supported.',
    source_path: sourcePath
  });
  expect(countResourceReferences()).toBe(0);
  expect(openDatabaseConnection().sqlite.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name = 'attachment_blobs'").get()).toEqual({ count: 0 });
  expect(listNodeAttachments('node-1')).toEqual([]);
});

it('returns explicit errors for unsupported formats and missing source files', async () => {
  seedNode('node-1');
  const vectorPath = path.join(tempRoot, 'vector.tiff');
  await fs.writeFile(vectorPath, 'II*\0not supported');

  await expect(importLocalImageAttachment('node-1', vectorPath)).resolves.toEqual({
    status: 'error',
    error_code: 'unsupported_format',
    message: 'Only valid png, jpg, webp, gif, avif, bmp, and svg image bytes are supported.',
    source_path: vectorPath
  });

  await expect(importLocalImageAttachment('node-1', path.join(tempRoot, 'missing.png'))).resolves.toEqual({
    status: 'error',
    error_code: 'source_not_found',
    message: 'The source image file does not exist.',
    source_path: path.join(tempRoot, 'missing.png')
  });
});

it('returns an explicit error when the app cannot persist the image file', async () => {
  seedNode('node-1');
  const sourcePath = path.join(tempRoot, 'cover.png');
  const imageBytes = createPngBytes();

  await fs.writeFile(sourcePath, imageBytes);
  const assetsDir = path.join(mockedDocumentsDir, 'Foliole', 'Assets');
  await fs.rm(assetsDir, { recursive: true, force: true });
  await fs.mkdir(path.dirname(assetsDir), { recursive: true });
  await fs.writeFile(assetsDir, 'not-a-directory');

  await expect(importLocalImageAttachment('node-1', sourcePath)).resolves.toEqual({
    status: 'error',
    error_code: 'storage_write_failed',
    message: 'The image could not be stored by the app.',
    source_path: sourcePath
  });
  expect(countResourceReferences()).toBe(0);
});
