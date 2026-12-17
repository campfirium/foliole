// @vitest-environment node

import { createHash, webcrypto } from 'node:crypto';
import fsSync from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { buildCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';

import { buildAttachmentAssetUrl } from './attachmentAssetUrl.js';
import { clearAttachmentLibraryPathSnapshot, publishAttachmentLibraryPathSnapshot } from './attachmentLibraryPathSnapshot.js';
import { resolveAttachmentFile, resolveAttachmentFileForSync, resolveAttachmentResource } from './resourceResolver.js';
import { resolveAttachmentStorageKeyPath } from './storagePath.js';

let tempRoot = '';

beforeEach(async () => { tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-resource-')); });
afterEach(async () => { vi.restoreAllMocks(); await fs.rm(tempRoot, { recursive: true, force: true }); });

const PNG_PREFIX = Buffer.from('89504e470d0a1a0a', 'hex');

function description(bytes: Buffer) {
  const contentHash = createHash('sha256').update(bytes).digest('hex');
  return {
    attachmentId: 'attachment-not-equal-to-hash', availability: 'local', contentHash,
    libraryScope: 'library-1', mimeType: 'image/png',
    storageKey: buildCanonicalAttachmentStorageKey(contentHash, 'image/png')!
  };
}

it('reads only the canonical file named by a self-contained description', async () => {
  const bytes = Buffer.concat([PNG_PREFIX, Buffer.from('image-bytes')]);
  const resource = description(bytes);
  const filePath = resolveAttachmentStorageKeyPath(tempRoot, resource.storageKey);
  await fs.writeFile(filePath, bytes);
  expect(await resolveAttachmentResource(resource.storageKey, tempRoot)).toEqual({
    status: 'ready', mime_type: 'image/png', resource_url: buildAttachmentAssetUrl(resource)
  });
});

it('rejects a hash mismatch and does not open a bare-name fallback', async () => {
  const bytes = Buffer.concat([PNG_PREFIX, Buffer.from('expected')]);
  const resource = description(bytes);
  await fs.writeFile(path.join(tempRoot, resource.contentHash), bytes);
  expect(await resolveAttachmentFile(resource.storageKey, tempRoot)).toEqual({ status: 'missing_file', mimeType: 'image/png' });
  await fs.writeFile(resolveAttachmentStorageKeyPath(tempRoot, resource.storageKey), Buffer.from('wrong'));
  expect(await resolveAttachmentFile(resource.storageKey, tempRoot)).toEqual({ status: 'missing_file', mimeType: 'image/png' });
});

it('rejects non-canonical keys before touching bytes', async () => {
  const resource = description(Buffer.concat([PNG_PREFIX, Buffer.from('bytes')]));
  expect(await resolveAttachmentFile(resource.contentHash, tempRoot)).toEqual({ status: 'not_found' });
});

it('returns not found without an active library instead of throwing', async () => {
  clearAttachmentLibraryPathSnapshot();
  const resource = description(Buffer.concat([PNG_PREFIX, Buffer.from('bytes')]));
  expect(await resolveAttachmentFile(resource.storageKey)).toEqual({ status: 'not_found' });
});

it('rejects bytes whose signature disagrees with the canonical extension', async () => {
  const bytes = Buffer.from('ffd8ff010203', 'hex');
  const contentHash = createHash('sha256').update(bytes).digest('hex');
  const storageKey = `${contentHash}.png`;
  await fs.writeFile(resolveAttachmentStorageKeyPath(tempRoot, storageKey), bytes);
  expect(await resolveAttachmentFile(storageKey, tempRoot)).toEqual({ status: 'missing_file', mimeType: 'image/png' });
});

it('rejects a symbolic link even when its target has the expected bytes', async () => {
  const bytes = Buffer.concat([PNG_PREFIX, Buffer.from('linked')]);
  const resource = description(bytes);
  const target = path.join(tempRoot, 'outside.png');
  await fs.writeFile(target, bytes);
  await fs.symlink(target, resolveAttachmentStorageKeyPath(tempRoot, resource.storageKey));
  expect(await resolveAttachmentFile(resource.storageKey, tempRoot)).toEqual({ status: 'missing_file', mimeType: 'image/png' });
});

it('resolves a large sync source without reading the complete file into memory', async () => {
  const bytes = Buffer.concat([PNG_PREFIX, Buffer.alloc(3 * 1024 * 1024, 0x5a)]);
  const resource = description(bytes);
  const filePath = resolveAttachmentStorageKeyPath(tempRoot, resource.storageKey);
  await fs.writeFile(filePath, bytes);
  publishAttachmentLibraryPathSnapshot({ assetsDir: tempRoot, libraryScope: 'library-1' });
  const fullRead = vi.spyOn(fsSync, 'readFileSync').mockImplementation(() => {
    throw new Error('full file read is forbidden');
  });
  try {
    expect(resolveAttachmentFileForSync(resource.storageKey)).toEqual({
      status: 'ready', filePath, mimeType: 'image/png', sizeBytes: bytes.length
    });
    expect(fullRead).not.toHaveBeenCalled();
  } finally { clearAttachmentLibraryPathSnapshot(); }
});

it('allows queued event-loop work to run while validating a large displayed attachment', async () => {
  const bytes = Buffer.concat([PNG_PREFIX, Buffer.alloc(24 * 1024 * 1024, 0x53)]);
  const resource = description(bytes);
  await fs.writeFile(resolveAttachmentStorageKeyPath(tempRoot, resource.storageKey), bytes);
  let serviced = false;
  const queued = new Promise<void>(resolve => setImmediate(() => { serviced = true; resolve(); }));
  try {
    const resolved = await resolveAttachmentFile(resource.storageKey, tempRoot);
    expect(resolved.status).toBe('ready');
    expect(serviced).toBe(true);
    if (resolved.status === 'ready') expect(resolved.sizeBytes).toBe(bytes.length);
  } finally { await queued; }
});


it('keeps an in-flight resource read bound to its starting library', async () => {
  const bytes = Buffer.concat([PNG_PREFIX, Buffer.from('original-library')]);
  const resource = description(bytes);
  await fs.writeFile(resolveAttachmentStorageKeyPath(tempRoot, resource.storageKey), bytes);
  const otherAssets = path.join(tempRoot, 'other');
  await fs.mkdir(otherAssets);
  publishAttachmentLibraryPathSnapshot({ assetsDir: tempRoot, libraryScope: 'original' });
  try {
    const pending = resolveAttachmentFile(resource.storageKey);
    publishAttachmentLibraryPathSnapshot({ assetsDir: otherAssets, libraryScope: 'other' });
    const resolved = await pending;
    expect(resolved).toMatchObject({ status: 'ready', sizeBytes: bytes.length });
    expect(await resolveAttachmentFile(resource.storageKey)).toMatchObject({ status: 'missing_file' });
  } finally { clearAttachmentLibraryPathSnapshot(); }
});

it('verifies a large PDF by streaming the hash, never reading the file whole', async () => {
  const bytes = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(9 * 1024 * 1024, 0x61)]);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const key = buildCanonicalAttachmentStorageKey(hash, 'application/pdf')!;
  const filePath = resolveAttachmentStorageKeyPath(tempRoot, key);
  await fs.writeFile(filePath, bytes);
  const digest = vi.spyOn(webcrypto.subtle, 'digest');
  const handleRead = vi.spyOn(fs, 'readFile');
  const resolved = await resolveAttachmentFile(key, tempRoot);
  expect(resolved).toEqual({ status: 'ready', filePath, mimeType: 'application/pdf', sizeBytes: bytes.length });
  expect(digest).not.toHaveBeenCalled();
  expect(handleRead).not.toHaveBeenCalled();
  await fs.writeFile(filePath, Buffer.concat([bytes.subarray(0, bytes.length - 1), Buffer.from('b')]));
  expect(await resolveAttachmentFile(key, tempRoot)).toEqual({ status: 'missing_file', mimeType: 'application/pdf' });
});
