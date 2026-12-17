import { beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ readRemoteImageResponse: vi.fn(), writeImageAttachment: vi.fn() }));
vi.mock('../../companionWorkspaceRuntimeRepository', () => ({ FolioleCompanionSync: native }));
vi.mock('../sync/framed/companionRequestSyncDatabaseHost', () => ({
  currentCompanionRequestSyncDatabaseHost: async () => ({ write: async () => {} })
}));
vi.mock('../sync/framed/companionFramedSyncFiles', () => ({
  currentCompanionFramedSyncFiles: () => ({ exclusive: async (_key: string, task: () => Promise<unknown>) => task() })
}));
vi.mock('../../companionRuntimeCapabilities', () => ({ requireAvailableCompanionRuntime: vi.fn() }));

import { importCompanionImageResource, importCompanionLocalImage } from './companionImageImporter';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=';
beforeEach(() => {
  vi.resetAllMocks();
  native.writeImageAttachment.mockResolvedValue({ storedFile: 'created' });
});

it('imports changed remote content under its own canonical identity', async () => {
  native.readRemoteImageResponse.mockResolvedValue({ status: 200, bytesBase64: png });
  const image = await importCompanionImageResource('https://images.example/image.png');
  expect(image.storageKey).toBe(`${image.contentHash}.png`);
  expect(image.contentHash).toMatch(/^[a-f0-9]{64}$/);
  expect(native.writeImageAttachment).toHaveBeenCalledWith({ bytesBase64: png,
    contentHash: image.contentHash, mimeType: 'image/png', storageKey: image.storageKey });
});

it('rejects a redirect into local infrastructure before a second native request', async () => {
  native.readRemoteImageResponse.mockResolvedValue({ status: 302, location: 'http://127.0.0.1/private' });
  await expect(importCompanionImageResource('https://images.example/image.png')).rejects.toThrow('url_rejected');
  expect(native.readRemoteImageResponse).toHaveBeenCalledTimes(1);
  expect(native.writeImageAttachment).not.toHaveBeenCalled();
});

it('bounds redirect chains without writing partial image data', async () => {
  native.readRemoteImageResponse.mockResolvedValue({ status: 302, location: '/again.png' });
  await expect(importCompanionImageResource('https://images.example/image.png')).rejects.toThrow('redirect_limit');
  expect(native.readRemoteImageResponse).toHaveBeenCalledTimes(6);
  expect(native.writeImageAttachment).not.toHaveBeenCalled();
});

it('does not write a failed or non-image response', async () => {
  native.readRemoteImageResponse.mockResolvedValueOnce({ status: 404 }).mockResolvedValueOnce({
    status: 200, bytesBase64: btoa('<html>not an image</html>')
  });
  await expect(importCompanionImageResource('https://images.example/image.png')).rejects.toThrow('download_failed');
  await expect(importCompanionImageResource('https://images.example/image.png')).rejects.toThrow('type_rejected');
  expect(native.writeImageAttachment).not.toHaveBeenCalled();
});

it('asks again with the article page origin as Referer when an image host refuses a plain request', async () => {
  native.readRemoteImageResponse.mockResolvedValueOnce({ status: 403 }).mockResolvedValueOnce({ status: 200, bytesBase64: png });
  await importCompanionImageResource('https://cdn.example/a.png', 'https://news.example/post/1?x=1#top');
  expect(native.readRemoteImageResponse.mock.calls).toEqual([
    [{ url: 'https://cdn.example/a.png' }],
    [{ referer: 'https://news.example/', url: 'https://cdn.example/a.png' }]
  ]);
});

it('sends no Referer for an image a plain request already gets, or without an article page', async () => {
  native.readRemoteImageResponse.mockResolvedValue({ status: 200, bytesBase64: png });
  await importCompanionImageResource('https://cdn.example/a.png', 'https://news.example/post/1');
  expect(native.readRemoteImageResponse).toHaveBeenCalledTimes(1);
  native.readRemoteImageResponse.mockReset().mockResolvedValue({ status: 403 });
  await expect(importCompanionImageResource('https://cdn.example/a.png')).rejects.toThrow('download_failed');
  expect(native.readRemoteImageResponse).toHaveBeenCalledTimes(1);
});

it('keeps the Referer off a plain http image from an https page, and asks again on each redirect hop', async () => {
  native.readRemoteImageResponse.mockResolvedValue({ status: 403 });
  await expect(importCompanionImageResource('http://cdn.example/a.png', 'https://news.example/post')).rejects.toThrow('download_failed');
  expect(native.readRemoteImageResponse).toHaveBeenCalledTimes(1);
  native.readRemoteImageResponse.mockReset()
    .mockResolvedValueOnce({ status: 302, location: 'https://cdn2.example/b.png' })
    .mockResolvedValueOnce({ status: 403 }).mockResolvedValueOnce({ status: 200, bytesBase64: png });
  await importCompanionImageResource('https://cdn.example/a.png', 'https://news.example/post');
  expect(native.readRemoteImageResponse.mock.calls[2]![0]).toEqual({ referer: 'https://news.example/', url: 'https://cdn2.example/b.png' });
});

it('retains the native file reuse result', async () => {
  native.readRemoteImageResponse.mockResolvedValue({ status: 200, bytesBase64: png });
  native.writeImageAttachment.mockResolvedValue({ storedFile: 'reused' });
  expect((await importCompanionImageResource('https://images.example/image.png')).storedFile).toBe('reused');
});

const pngFile = (name = 'Photo.png') => new File([Uint8Array.from(atob(png), value => value.charCodeAt(0))], name, { type: 'image/png' });

it('stores a picked local image under the same canonical identity as the downloaded bytes', async () => {
  native.readRemoteImageResponse.mockResolvedValue({ status: 200, bytesBase64: png });
  const remote = await importCompanionImageResource('https://images.example/image.png');
  const local = await importCompanionLocalImage(pngFile());
  expect(local.storageKey).toBe(remote.storageKey);
  expect(local.originalName).toBe('Photo.png');
  expect(native.writeImageAttachment).toHaveBeenLastCalledWith({ bytesBase64: png,
    contentHash: local.contentHash, mimeType: 'image/png', storageKey: local.storageKey });
});

it('does not store a picked file that is not an image or exceeds the shared size limit', async () => {
  await expect(importCompanionLocalImage(new File(['<html>not an image</html>'], 'page.png', { type: 'image/png' })))
    .rejects.toThrow('type_rejected');
  const large = new File([new Uint8Array(1)], 'large.png', { type: 'image/png' });
  Object.defineProperty(large, 'size', { value: 32 * 1024 * 1024 + 1 });
  await expect(importCompanionLocalImage(large)).rejects.toThrow('local_image_size_rejected');
  await expect(importCompanionLocalImage(new File([], 'empty.png'))).rejects.toThrow('local_image_size_rejected');
  expect(native.writeImageAttachment).not.toHaveBeenCalled();
});

it('imports remote and local AVIF and BMP images under canonical storage keys', async () => {
  const avifBytes = Uint8Array.from([
    0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0, 0x6d, 0x69, 0x66, 0x31, 0x6d, 0x69, 0x61, 0x66
  ]);
  const avifBase64 = btoa(String.fromCharCode(...avifBytes));
  const bmpBytes = new Uint8Array(58);
  const bmpView = new DataView(bmpBytes.buffer);
  bmpBytes[0] = 0x42; bmpBytes[1] = 0x4d;
  bmpView.setUint32(2, 58, true); bmpView.setUint32(10, 54, true); bmpView.setUint32(14, 40, true);
  bmpView.setInt32(18, 2, true); bmpView.setInt32(22, 2, true);
  const bmpBase64 = btoa(String.fromCharCode(...bmpBytes));

  native.readRemoteImageResponse.mockResolvedValueOnce({ status: 200, bytesBase64: avifBase64 });
  const remoteAvif = await importCompanionImageResource('https://images.example/shot@2x.avif');
  expect(remoteAvif.mimeType).toBe('image/avif');
  expect(remoteAvif.storageKey).toBe(`${remoteAvif.contentHash}.avif`);

  const localBmp = await importCompanionLocalImage(new File([bmpBytes], 'diagram.bmp', { type: 'image/bmp' }));
  expect(localBmp.mimeType).toBe('image/bmp');
  expect(localBmp.storageKey).toBe(`${localBmp.contentHash}.bmp`);
  expect(native.writeImageAttachment).toHaveBeenLastCalledWith({
    bytesBase64: bmpBase64, contentHash: localBmp.contentHash, mimeType: 'image/bmp', storageKey: localBmp.storageKey
  });
});
