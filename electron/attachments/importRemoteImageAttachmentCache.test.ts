// @vitest-environment node

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const {
  importImageAttachmentBytes,
  normalizeImageFileName,
  registerNodeImageSources,
  resolveImageMimeType,
  runWithDatabaseConnectionOwner
} = vi.hoisted(() => ({
  importImageAttachmentBytes: vi.fn(),
  normalizeImageFileName: vi.fn((value: string) => value || 'pasted-image.png'),
  registerNodeImageSources: vi.fn(),
  resolveImageMimeType: vi.fn(),
  runWithDatabaseConnectionOwner: vi.fn(async (execute: () => unknown) => execute())
}));

vi.mock('./importImageAttachmentBytes.js', () => ({
  importImageAttachmentBytes,
  normalizeImageFileName,
  resolveImageMimeType
}));
vi.mock('../database/connection.js', () => ({ runWithDatabaseConnectionOwner }));
vi.mock('../database/nodeImageSources.js', () => ({ registerNodeImageSources }));

import {
  configureRemoteImagePipelineCacheRoot,
  fetchRemoteImageMetadata,
  fetchRemoteImageResource,
  importRemoteImageAttachment,
  resetRemoteImagePipelineForTests
} from './remoteImagePipeline.js';

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
  0, 0, 1, 0x40, 0, 0, 0, 0xf0
]);

let tempRoot: string;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  resetRemoteImagePipelineForTests();
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-remote-image-cache-'));
  configureRemoteImagePipelineCacheRoot(tempRoot);
});

afterEach(async () => {
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('imports from the remote image cache without downloading again', async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(PNG_BYTES, {
      headers: { 'content-type': 'image/png' },
      status: 200
    })
  );
  vi.stubGlobal('fetch', fetchMock);
  const imported = {
    status: 'imported',
    attachment_id: 'hash-1',
    attachment_record: 'created',
    created_at: '2026-09-20T00:00:00.000Z',
    hash: 'hash-1',
    mime_type: 'image/png',
    original_name: 'cover.png',
    size_bytes: PNG_BYTES.length,
    storage_key: 'hash-1.png',
    stored_file: 'created'
  } as const;
  importImageAttachmentBytes.mockResolvedValue(imported);

  await fetchRemoteImageResource('https://example.com/images/cover.png');
  resetRemoteImagePipelineForTests();
  configureRemoteImagePipelineCacheRoot(tempRoot);
  fetchMock.mockRejectedValue(new Error('offline'));

  await expect(fetchRemoteImageMetadata('https://example.com/images/cover.png'))
    .resolves.toEqual({ height: 240, width: 320 });
  await expect(importRemoteImageAttachment({
    nodeId: 'node-1',
    sourceUrl: 'https://example.com/images/cover.png'
  })).resolves.toEqual(imported);
  expect(importImageAttachmentBytes).toHaveBeenCalledWith(expect.objectContaining({
    bytes: PNG_BYTES
  }));
  expect(registerNodeImageSources).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('caches and localizes AVIF and BMP remote images offline after first fetch', async () => {
  const ispe = Buffer.alloc(20);
  ispe.writeUInt32BE(20, 0);
  ispe.write('ispe', 4, 'ascii');
  ispe.writeUInt32BE(640, 12);
  ispe.writeUInt32BE(480, 16);
  const ipco = Buffer.concat([Buffer.from([0, 0, 0, 8 + ispe.length]), Buffer.from('ipco'), ispe]);
  const iprp = Buffer.concat([Buffer.from([0, 0, 0, 8 + ipco.length]), Buffer.from('iprp'), ipco]);
  const meta = Buffer.concat([Buffer.from([0, 0, 0, 12 + iprp.length]), Buffer.from('meta'), Buffer.alloc(4), iprp]);
  const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypavif'), Buffer.alloc(4), Buffer.from('mif1miaf')]);
  const avifBytes = new Uint8Array(Buffer.concat([ftyp, meta]));

  const bmpBytes = new Uint8Array(58);
  const bmpView = new DataView(bmpBytes.buffer);
  bmpBytes[0] = 0x42; bmpBytes[1] = 0x4d;
  bmpView.setUint32(2, 58, true); bmpView.setUint32(10, 54, true); bmpView.setUint32(14, 40, true);
  bmpView.setInt32(18, 320, true); bmpView.setInt32(22, 200, true);

  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(avifBytes, { headers: { 'content-type': 'image/avif' }, status: 200 }))
    .mockResolvedValueOnce(new Response(bmpBytes, { headers: { 'content-type': 'image/bmp' }, status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  importImageAttachmentBytes.mockImplementation(async ({ mimeType, originalName }: { mimeType: string; originalName: string }) => ({
    status: 'imported',
    attachment_id: 'hash-1',
    attachment_record: 'created',
    created_at: '2026-12-10T00:00:00.000Z',
    hash: 'hash-1',
    mime_type: mimeType,
    original_name: originalName,
    size_bytes: 58,
    storage_key: `hash-1.${mimeType === 'image/avif' ? 'avif' : 'bmp'}`,
    stored_file: 'created'
  }));

  await fetchRemoteImageResource('https://example.com/images/photo.avif');
  await fetchRemoteImageResource('https://example.com/images/scan.bmp');
  resetRemoteImagePipelineForTests();
  configureRemoteImagePipelineCacheRoot(tempRoot);
  fetchMock.mockRejectedValue(new Error('offline'));

  await expect(fetchRemoteImageMetadata('https://example.com/images/photo.avif')).resolves.toEqual({ height: 480, width: 640 });
  await expect(fetchRemoteImageMetadata('https://example.com/images/scan.bmp')).resolves.toEqual({ height: 200, width: 320 });
  await expect(importRemoteImageAttachment({ nodeId: 'node-1', sourceUrl: 'https://example.com/images/photo.avif' }))
    .resolves.toMatchObject({ mime_type: 'image/avif', status: 'imported', storage_key: 'hash-1.avif' });
  await expect(importRemoteImageAttachment({ nodeId: 'node-1', sourceUrl: 'https://example.com/images/scan.bmp' }))
    .resolves.toMatchObject({ mime_type: 'image/bmp', status: 'imported', storage_key: 'hash-1.bmp' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
