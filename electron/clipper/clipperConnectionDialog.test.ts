// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ showMessageBox: vi.fn() }));
vi.mock('electron', () => ({
  app: { focus: vi.fn(), getLocale: () => 'en-US' }, dialog: { showMessageBox: mocks.showMessageBox }
}));

import { confirmClipperConnection } from './clipperConnectionDialog.js';

const OFFICIAL = 'chrome-extension://jejhdoffbnpiifbcpjifbnhmogbjegdp';

beforeEach(() => mocks.showMessageBox.mockReset().mockResolvedValue({ response: 1 }));

it('asks in the main window, since a question without one stops the app on macOS', async () => {
  const window = { id: 1 };
  expect(await confirmClipperConnection(OFFICIAL, async () => window as never)).toBe(true);
  expect(mocks.showMessageBox).toHaveBeenCalledWith(window, expect.objectContaining({ defaultId: 1 }));
});

it('recognizes the extension from the Chrome Web Store', async () => {
  await confirmClipperConnection('chrome-extension://cjkdecachhidpgcdljhnaplpmlhoajce', async () => ({}) as never);
  expect(mocks.showMessageBox.mock.calls[0]?.[1]).toMatchObject({ defaultId: 1, message: expect.stringContaining('official') });
});

it('names an unknown extension and does not suggest allowing it', async () => {
  mocks.showMessageBox.mockResolvedValue({ response: 0 });
  expect(await confirmClipperConnection('chrome-extension://unknown', async () => ({}) as never)).toBe(false);
  expect(mocks.showMessageBox.mock.calls[0]?.[1]).toMatchObject({ defaultId: 0, detail: expect.stringContaining('unknown') });
});

it('says that Firefox does not tell which extension is asking', async () => {
  await confirmClipperConnection('moz-extension://0c5a1f52-7d0b-4a53-9c1e-2f7f5a1b3c4d', async () => ({}) as never);
  expect(mocks.showMessageBox.mock.calls[0]?.[1]).toMatchObject({ defaultId: 0, detail: expect.stringContaining('Firefox does not say') });
});
