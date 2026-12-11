// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  dialog: vi.fn(), references: vi.fn(), description: vi.fn(), resolve: vi.fn(),
  fromBuffer: vi.fn(), fromPath: vi.fn(), writeImage: vi.fn()
}));
vi.mock('electron', () => ({ dialog: { showSaveDialog: fixture.dialog },
  nativeImage: { createFromBuffer: fixture.fromBuffer, createFromPath: fixture.fromPath }
}));
vi.mock('../clipboardAccess.js', () => ({ electronClipboardAccess: { writeImage: fixture.writeImage } }));
vi.mock('../database/attachmentResourceDescription.js', () => ({ loadAttachmentResourceDescription: fixture.description }));
vi.mock('../database/nodeResources.js', () => ({ loadNodeResourceReferences: fixture.references }));
vi.mock('./resourceResolver.js', () => ({ resolveAttachmentFile: fixture.resolve }));

import { copyAttachmentImageToClipboard, exportAttachmentImage } from './attachmentImageActions.js';

const key = `${'a'.repeat(64)}.png`;
beforeEach(() => {
  vi.clearAllMocks();
  fixture.description.mockReturnValue({ attachmentId: 'a'.repeat(64), storageKey: key });
  fixture.resolve.mockReturnValue({ status: 'ready', filePath: `/library/Assets/${key}`, mimeType: 'image/png' });
  fixture.dialog.mockResolvedValue({ canceled: true });
  fixture.references.mockImplementation((nodeId: string) => [{
    storage_key: key, role: 'image', original_name: nodeId === 'first' ? 'First.png' : 'Second.png'
  }]);
});

it('exports shared bytes with the original name belonging to the selected article', async () => {
  await exportAttachmentImage(key, null, 'first');
  await exportAttachmentImage(key, null, 'second');
  expect(fixture.resolve).toHaveBeenCalledWith(key);
  expect(fixture.dialog.mock.calls.map(([options]) => options.defaultPath)).toEqual(['First.png', 'Second.png']);
});

it('uses the canonical filename when the article has no original-name descriptor', async () => {
  fixture.references.mockReturnValue([]);
  await exportAttachmentImage(key, null, 'first');
  expect(fixture.dialog).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: key }));
});

it('uses AVIF and BMP extensions and filters when exporting without an original name', async () => {
  fixture.references.mockReturnValue([]);
  const avifKey = `${'b'.repeat(64)}.avif`;
  fixture.description.mockReturnValueOnce({ attachmentId: 'b'.repeat(64), storageKey: avifKey });
  fixture.resolve.mockReturnValueOnce({ status: 'ready', filePath: `/library/Assets/${avifKey}`, mimeType: 'image/avif' });
  await exportAttachmentImage(avifKey, null, 'first');
  expect(fixture.dialog).toHaveBeenLastCalledWith(expect.objectContaining({
    defaultPath: avifKey,
    filters: [{ extensions: ['avif'], name: 'Image files' }]
  }));

  const bmpKey = `${'c'.repeat(64)}.bmp`;
  fixture.description.mockReturnValueOnce({ attachmentId: 'c'.repeat(64), storageKey: bmpKey });
  fixture.resolve.mockReturnValueOnce({ status: 'ready', filePath: `/library/Assets/${bmpKey}`, mimeType: 'image/bmp' });
  await exportAttachmentImage(bmpKey, null, 'first');
  expect(fixture.dialog).toHaveBeenLastCalledWith(expect.objectContaining({
    defaultPath: bmpKey,
    filters: [{ extensions: ['bmp'], name: 'Image files' }]
  }));
});

it('copies the converted PNG when one is supplied, otherwise the stored file', async () => {
  const image = { isEmpty: () => false };
  fixture.fromBuffer.mockReturnValue(image);
  fixture.fromPath.mockReturnValue(image);

  await expect(copyAttachmentImageToClipboard(key, Buffer.from('png').toString('base64')))
    .resolves.toEqual({ status: 'copied' });
  expect(fixture.fromBuffer).toHaveBeenCalledWith(Buffer.from('png'));
  expect(fixture.fromPath).not.toHaveBeenCalled();

  await copyAttachmentImageToClipboard(key);
  expect(fixture.fromPath).toHaveBeenCalledWith(`/library/Assets/${key}`);
  expect(fixture.writeImage).toHaveBeenCalledTimes(2);
});
