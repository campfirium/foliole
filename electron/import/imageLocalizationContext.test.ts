// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchRemoteImageResource: vi.fn(),
  importImageAttachmentResource: vi.fn()
}));

vi.mock('../attachments/remoteImagePipeline.js', () => ({
  fetchRemoteImageResource: mocks.fetchRemoteImageResource
}));

vi.mock('../attachments/importImageAttachmentResource.js', () => ({
  importImageAttachmentResource: mocks.importImageAttachmentResource
}));

vi.mock('../database/attachments.js', () => ({
  createNodeAttachmentLink: vi.fn()
}));

import { ImageLocalizationContext } from './imageLocalizationContext.js';

const largePngBytes = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x05, 0x00,
  0x00, 0x00, 0x03, 0xc0
]);

beforeEach(() => {
  mocks.fetchRemoteImageResource.mockReset();
  mocks.importImageAttachmentResource.mockReset();
  mocks.fetchRemoteImageResource.mockResolvedValue({
    resource: {
      bytes: largePngBytes,
      intrinsicSize: { height: 960, width: 1280 },
      mimeType: 'image/png',
      originalName: 'image.png',
      sourceUrl: 'https://cdn.example.com/image.png'
    },
    status: 'ready'
  });
  mocks.importImageAttachmentResource.mockResolvedValue({
    attachment_id: 'attachment-large-image',
    hash: 'a'.repeat(64),
    mime_type: 'image/png',
    original_name: 'image.png',
    storage_key: `${'a'.repeat(64)}.png`,
    status: 'ok'
  });
});

it('turns localized large inline images into independent blocks', async () => {
  const context = new ImageLocalizationContext();

  await expect(context.localizeMarkdown('Lead ![](https://cdn.example.com/image.png) trailing')).resolves.toEqual({
    resourceReferences: [{ storage_key: `${'a'.repeat(64)}.png`, original_name: 'image.png', role: 'image' }],
    attachmentIds: ['attachment-large-image'],
    imageSources: { [`${'a'.repeat(64)}.png`]: 'https://cdn.example.com/image.png' },
    degradedMessages: [],
    text: `Lead\n\n![](asset://${'a'.repeat(64)}.png)\n\ntrailing`
  });
  expect(mocks.importImageAttachmentResource).toHaveBeenCalledOnce();
});

it('omits 1x1 tracking images before attachment persistence', async () => {
  mocks.fetchRemoteImageResource.mockResolvedValue({
    resource: {
      bytes: new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00]),
      intrinsicSize: null,
      mimeType: 'image/gif',
      originalName: 'stat',
      sourceUrl: 'https://cdn.example.com/stat'
    },
    status: 'ready'
  });
  const context = new ImageLocalizationContext();

  await expect(context.localizeMarkdown('Lead![tracking](https://cdn.example.com/stat)tail')).resolves.toEqual({
    resourceReferences: [],
    attachmentIds: [],
    imageSources: {},
    degradedMessages: [],
    text: 'Leadtail'
  });
  expect(mocks.importImageAttachmentResource).not.toHaveBeenCalled();
});

it('bypasses the failure cache and retries once for import-time localization', async () => {
  mocks.fetchRemoteImageResource
    .mockResolvedValueOnce({
      error: { error_code: 'download_failed', message: 'Temporary failure', source_path: 'source', status: 'error' },
      status: 'error'
    })
    .mockResolvedValueOnce({
      resource: {
        bytes: largePngBytes,
        intrinsicSize: { height: 960, width: 1280 },
        mimeType: 'image/png',
        originalName: 'image.png',
        sourceUrl: 'https://cdn.example.com/image.png'
      },
      status: 'ready'
    });
  const context = new ImageLocalizationContext({ bypassFailureCache: true, fetchAttempts: 2 });

  const result = await context.localizeMarkdown('![](https://cdn.example.com/image.png)');

  expect(result.text).toContain(`asset://${'a'.repeat(64)}.png`);
  expect(mocks.fetchRemoteImageResource).toHaveBeenNthCalledWith(1,
    'https://cdn.example.com/image.png', { bypassFailureCache: true, sourceOrigin: null });
  expect(mocks.fetchRemoteImageResource).toHaveBeenNthCalledWith(2,
    'https://cdn.example.com/image.png', { bypassFailureCache: true, sourceOrigin: null });
});

it('hands the article page origin to every image fetch so a hotlink-protected host can be asked with a Referer', async () => {
  mocks.fetchRemoteImageResource.mockResolvedValue({
    error: { error_code: 'download_failed', message: 'x', source_path: 'source', status: 'error' }, status: 'error'
  });
  await new ImageLocalizationContext({ fetchAttempts: 2, sourceOrigin: 'https://sspai.com/' })
    .localizeMarkdown('![](https://cdn.example.com/image.png)');
  expect(mocks.fetchRemoteImageResource).toHaveBeenCalledTimes(2);
  for (const call of mocks.fetchRemoteImageResource.mock.calls) {
    expect(call[1]).toMatchObject({ sourceOrigin: 'https://sspai.com/' });
  }
});
