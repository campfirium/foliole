import { beforeEach, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ platform: 'android', native: true, available: true, hasClipboardImage: vi.fn(), readClipboardImage: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => host.platform, isNativePlatform: () => host.native, isPluginAvailable: () => host.available },
  registerPlugin: () => ({ hasClipboardImage: host.hasClipboardImage, readClipboardImage: host.readClipboardImage })
}));

import { hasClipboardImage, readClipboardImage } from './imageClipboard';

beforeEach(() => {
  vi.resetAllMocks();
  host.native = true; host.platform = 'android'; host.available = true;
});

it.each(['android', 'ios'])('reports a native %s clipboard image without reading it', async platform => {
  host.platform = platform;
  host.hasClipboardImage.mockResolvedValue({ available: true });
  await expect(hasClipboardImage()).resolves.toBe(true);
  expect(host.readClipboardImage).not.toHaveBeenCalled();
});

it('reports no image when the clipboard holds none, the check fails, or the host is a browser preview', async () => {
  host.hasClipboardImage.mockResolvedValue({ available: false });
  await expect(hasClipboardImage()).resolves.toBe(false);
  host.hasClipboardImage.mockRejectedValue(new Error('boom'));
  await expect(hasClipboardImage()).resolves.toBe(false);
  host.platform = 'foliole-browser-preview';
  await expect(hasClipboardImage()).resolves.toBe(false);
});

it('turns the native bytes into an image file with a matching type', async () => {
  host.readClipboardImage.mockResolvedValue({ bytesBase64: btoa('png-bytes'), mimeType: 'image/png' });
  const file = await readClipboardImage();
  expect(file?.type).toBe('image/png');
  expect(file?.name).toBe('Pasted image.png');
  expect(file?.size).toBe(9);
  expect(await file!.text()).toBe('png-bytes');
});

it('returns null when the clipboard no longer holds an image', async () => {
  host.readClipboardImage.mockResolvedValue({});
  await expect(readClipboardImage()).resolves.toBeNull();
});

it('keeps native failures visible, including the oversize rejection', async () => {
  host.readClipboardImage.mockRejectedValue(new Error('clipboard_image_too_large'));
  await expect(readClipboardImage()).rejects.toThrow('clipboard_image_too_large');
});

it.each([{ bytesBase64: 7, mimeType: 'image/png' }, { bytesBase64: 'AA==', mimeType: 7 }, null])('rejects malformed native responses: %j', async result => {
  host.readClipboardImage.mockResolvedValue(result);
  await expect(readClipboardImage()).rejects.toThrow('Invalid image clipboard response');
});
