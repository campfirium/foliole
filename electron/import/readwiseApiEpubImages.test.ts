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

import type { PreparedReadwiseApiDocument } from '../../lib/core/readwise/readwiseApiImport.js';

import { prepareReadwiseApiEpubImages } from './readwiseApiEpubImages.js';

beforeEach(() => {
  mocks.fetchRemoteImageResource.mockReset();
  mocks.importImageAttachmentResource.mockReset();
  mocks.fetchRemoteImageResource.mockImplementation(async (sourceUrl: string) => ({
    resource: {
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'image/png',
      originalName: `${new URL(sourceUrl).pathname.split('/').at(-1) ?? 'image'}.png`,
      sourceUrl
    },
    status: 'ready'
  }));
  mocks.importImageAttachmentResource.mockImplementation(async (input: { originalName: string }) => ({
    attachment_id: `attachment-${input.originalName}`,
    hash: 'a'.repeat(64),
    mime_type: 'image/png',
    original_name: input.originalName,
    storage_key: `${'a'.repeat(64)}.png`,
    status: 'imported'
  }));
});

it('localizes body images independently from the document cover', async () => {
  const prepared = await prepareReadwiseApiEpubImages(documentFixture());

  expect(prepared).not.toBeNull();
  expect(prepared?.accounting).toEqual({
    conversionDroppedCount: 0,
    localizedBodyCount: 2,
    sourceBodyCount: 3,
    treeBodyCount: 3,
    unavailableBodyCount: 1
  });
  expect(prepared?.rootBody).toContain(`asset://${'a'.repeat(64)}.png`);
  expect(prepared?.sections[0]?.content).toContain(`asset://${'a'.repeat(64)}.png`);
  expect(prepared?.sections[0]?.content).toContain('**Image unavailable.**');
  expect(prepared?.rootBody).not.toContain('https://');
  expect(prepared?.sections[0]?.content).not.toContain('https://');
  expect(prepared?.rootImageSources).toEqual({ [`${'a'.repeat(64)}.png`]: 'https://cdn.example.com/root.png' });
  expect(prepared?.sections[0]?.imageSources).toEqual({ [`${'a'.repeat(64)}.png`]: 'https://cdn.example.com/section.png' });
  expect(JSON.stringify(prepared)).not.toContain('../images/missing.png');
  expect(prepared?.rootAttachmentIds).toEqual([
    'attachment-root.png.png'
  ]);
  expect(prepared?.sections[0]?.attachmentIds).toEqual(['attachment-section.png.png']);
  expect(mocks.fetchRemoteImageResource).toHaveBeenCalledTimes(2);
  expect(mocks.fetchRemoteImageResource).toHaveBeenCalledWith(expect.any(String), { bypassFailureCache: true, sourceOrigin: null });
});

function documentFixture(): PreparedReadwiseApiDocument {
  return {
    annotations: [],
    body: 'Reader body',
    category: 'epub',
    coverImageUrl: 'https://cdn.example.com/cover.jpg',
    degradedReason: null,
    epubStructure: {
      degradedReason: null,
      imageCount: 3,
      markerCount: 1,
      rootBody: '![](https://cdn.example.com/root.png)',
      sections: [{
        content: '![](https://cdn.example.com/section.png)\n\n![](../images/missing.png)',
        headingLevel: 1,
        markerKey: 'chapter',
        title: 'Chapter'
      }]
    },
    id: 'epub-1',
    metadata: { author: null, category: 'epub', readerUrl: null, sourceUrl: null, title: 'Book' },
    title: 'Book',
    unmatchedAnnotationCount: 0,
    updatedAt: '2026-09-08T00:00:00.000Z'
  };
}
