import { afterEach, expect, it, vi } from 'vitest';

import { TEST_ATTACHMENT_ASSET_URL, TEST_ATTACHMENT_HASH } from '../../../test/attachmentResourceTestSupport';
import { collectImageMatches } from '../model/markdownImageMatches';

vi.mock('../../../shared/platform/runtimeInvoke', () => ({
  getRuntimeInvoke: vi.fn(() => async (_command: string, args: { storage_key?: string }) =>
    ({ status: 'ready', resource_url: `foliole-asset://attachment/${args.storage_key}`, mime_type: 'image/png' }))
}));

import { forgetImage } from './liveMarkdownImageMemory';
import { createMarkdownImageWidgetDom } from './liveMarkdownImages';
import { prepareLocalImages, prepareOpeningTopicImages } from './preparedLocalImages';

const markdown = `![Cover](${TEST_ATTACHMENT_ASSET_URL})`;
const change = { from: 0, to: 0, insert: markdown };

function createWidget() {
  return createMarkdownImageWidgetDom(collectImageMatches(0, markdown)[0]!);
}

afterEach(() => {
  delete (HTMLImageElement.prototype as Partial<HTMLImageElement>).decode;
  vi.restoreAllMocks();
  forgetImage(TEST_ATTACHMENT_ASSET_URL);
});

it('mounts the decoded local image as soon as the replacing widget is created', async () => {
  const decoded: HTMLImageElement[] = [];
  HTMLImageElement.prototype.decode = function decode(this: HTMLImageElement) {
    decoded.push(this);
    return Promise.resolve();
  };
  const release = await prepareLocalImages([change]);

  const image = createWidget().querySelector('img');
  release();

  expect(image).toBe(decoded[0]);
  expect(image).toHaveAttribute('alt', 'Cover');
  expect(image?.getAttribute('src')).toContain(TEST_ATTACHMENT_HASH);
  expect(image).toHaveClass('cm-md-image-element');
});

it('drops a prepared image that no widget took and keeps the normal flow after a failed decode', async () => {
  HTMLImageElement.prototype.decode = () => Promise.resolve();
  (await prepareLocalImages([change]))();
  HTMLImageElement.prototype.decode = () => Promise.reject(new Error('decode failed'));
  await prepareLocalImages([change]);

  expect(createWidget().querySelector('img')).toBeNull();
});

function mockImageSize() {
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(400);
}

it('gives an opening topic its decoded image at full size on the first mount', async () => {
  mockImageSize();
  const decoded: HTMLImageElement[] = [];
  HTMLImageElement.prototype.decode = function decode(this: HTMLImageElement) {
    decoded.push(this);
    return Promise.resolve();
  };
  await prepareOpeningTopicImages(`Intro\n\n${markdown}\n\nText below`);

  const widget = createWidget();
  expect(widget.querySelector('img')).toBe(decoded[0]);
  expect(widget.querySelector<HTMLElement>('.cm-md-image-surface')?.style.aspectRatio).toBe('800 / 400');
});

it('stops waiting for a slow image but still reserves its known size', async () => {
  mockImageSize();
  HTMLImageElement.prototype.decode = () => new Promise(() => {});
  await prepareOpeningTopicImages(markdown);

  expect(createWidget().querySelector<HTMLElement>('.cm-md-image-surface')?.style.aspectRatio).toBe('800 / 400');
});
