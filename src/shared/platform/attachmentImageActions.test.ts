import { beforeEach, expect, it, vi } from 'vitest';

import { copyAttachmentImageToClipboard, exportAttachmentImage } from './attachmentImageActions';
import { getRuntimeInvoke } from './runtimeInvoke';

vi.mock('./attachmentResources', () => ({
  resolveRuntimeAttachmentResource: vi.fn(async () => ({ status: 'ready', resource_url: 'foliole-asset://attachment/x' }))
}));

vi.mock('./runtimeInvoke', () => ({
  getRuntimeInvoke: vi.fn()
}));

beforeEach(() => {
  vi.mocked(getRuntimeInvoke).mockReset();
  vi.unstubAllGlobals();
});

it.each(['avif', 'bmp', 'gif', 'webp'])('converts a %s attachment to PNG before copying', async (extension) => {
  const invoke = vi.fn().mockResolvedValue({ status: 'copied' });
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['source']) }));
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['png'])));
  const storageKey = `${'c'.repeat(64)}.${extension}`;

  await expect(copyAttachmentImageToClipboard(storageKey)).resolves.toEqual({ status: 'copied' });
  expect(invoke).toHaveBeenCalledWith('copy_attachment_image_to_clipboard', {
    storage_key: storageKey, png_base64: btoa('png')
  });
});

it('does not touch the clipboard when the attachment cannot be decoded', async () => {
  const invoke = vi.fn();
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('unreadable')));

  await expect(copyAttachmentImageToClipboard(`${'d'.repeat(64)}.avif`)).resolves.toEqual({ status: 'invalid_image' });
  expect(invoke).not.toHaveBeenCalled();
});

it('copies attachment images through the native bridge', async () => {
  const invoke = vi.fn().mockResolvedValue({ status: 'copied' });
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke);

  await expect(copyAttachmentImageToClipboard(`${'a'.repeat(64)}.png`)).resolves.toEqual({ status: 'copied' });
  expect(invoke).toHaveBeenCalledWith('copy_attachment_image_to_clipboard', { storage_key: `${'a'.repeat(64)}.png` });
});

it('exports attachment images through the native bridge', async () => {
  const invoke = vi.fn().mockResolvedValue({ status: 'saved', path: '/tmp/cover.png' });
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke);

  await expect(exportAttachmentImage(`${'b'.repeat(64)}.jpg`)).resolves.toEqual({ status: 'saved', path: '/tmp/cover.png' });
  expect(invoke).toHaveBeenCalledWith('export_attachment_image', { storage_key: `${'b'.repeat(64)}.jpg` });
});
