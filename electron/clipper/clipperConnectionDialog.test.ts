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

it('names an unknown extension and does not suggest allowing it', async () => {
  mocks.showMessageBox.mockResolvedValue({ response: 0 });
  expect(await confirmClipperConnection('chrome-extension://unknown', async () => ({}) as never)).toBe(false);
  expect(mocks.showMessageBox.mock.calls[0]?.[1]).toMatchObject({ defaultId: 0, detail: expect.stringContaining('unknown') });
});
