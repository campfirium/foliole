import { afterEach, expect, it, vi } from 'vitest';

import { copyAttachmentImageToClipboard, exportAttachmentImage } from './attachmentImageActions';
import { readDemoAttachmentBlob } from './desktop/demoAttachmentBlob';

vi.mock('./runtime/demoRuntime', () => ({ getDemoRuntimeState: () => ({ isDemo: true }) }));
vi.mock('./desktop/demoAttachmentBlob', () => ({ readDemoAttachmentBlob: vi.fn() }));

const key = `${'a'.repeat(64)}.png`;

afterEach(() => vi.restoreAllMocks());

it('copies a Demo image through the browser clipboard', async () => {
  const write = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { write } });
  vi.stubGlobal('ClipboardItem', class { constructor(readonly items: Record<string, Blob>) {} });
  vi.mocked(readDemoAttachmentBlob).mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
  await expect(copyAttachmentImageToClipboard(key)).resolves.toEqual({ status: 'copied' });
  expect(write).toHaveBeenCalledTimes(1);
});

it('saves a Demo image as a browser download and reports a missing one', async () => {
  vi.mocked(readDemoAttachmentBlob).mockResolvedValueOnce(new Blob(['png'], { type: 'image/png' }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  await expect(exportAttachmentImage(key)).resolves.toEqual({ status: 'saved', path: key });
  expect(click).toHaveBeenCalledTimes(1);
  vi.mocked(readDemoAttachmentBlob).mockResolvedValueOnce(null);
  await expect(exportAttachmentImage(key)).resolves.toEqual({ status: 'not_found', path: null });
});
