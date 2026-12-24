import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

test('a link panel resizes from its left side, stays put at the window edge and moves by its header', async ({ desktopWindow }) => {
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<title>Page</title><p>Page text</p>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/page`;
  try {
    await expectWorkspaceShell(desktopWindow);
    await desktopWindow.evaluate(async (href) => {
      const api = window.__folioleWorkspaceDebug;
      await api?.seedNodes?.([{ content: `# Links\n\n[Page](${href})`, id: 'window-page', kind: 'topic', title: 'Links' }]);
      await api?.openNode?.('window-page');
    }, url);
    await desktopWindow.locator(`[data-md-link-url="${url}"]`).click();
    const panel = desktopWindow.getByRole('dialog').filter({ has: desktopWindow.locator('webview') });
    await expect(panel).toBeVisible();
    const box = async () => {
      const { height, width, x, y } = (await panel.boundingBox())!;
      return { height: Math.round(height), width: Math.round(width), x: Math.round(x), y: Math.round(y) };
    };
    const drag = async (from: { x: number; y: number }, by: { x: number; y: number }) => {
      await desktopWindow.mouse.move(from.x, from.y);
      await desktopWindow.mouse.down();
      await desktopWindow.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
      await desktopWindow.mouse.up();
    };

    // The title bar behind the panel drags the whole app; the panel has to be left out of it.
    await expect(panel.locator('..')).toHaveCSS('app-region', 'no-drag');

    const opened = await box();
    const middle = opened.y + opened.height / 2;
    await drag({ x: opened.x + opened.width + 1, y: middle }, { x: 14, y: 0 });
    expect(await box()).toEqual(opened);

    await drag({ x: opened.x - 1, y: middle }, { x: 300, y: 0 });
    const narrow = { ...opened, width: opened.width - 300, x: opened.x + 300 };
    expect(await box()).toEqual(narrow);
    await desktopWindow.mouse.move(300, 500, { steps: 4 });
    expect(await box()).toEqual(narrow);

    await drag({ x: narrow.x + 40, y: narrow.y + 12 }, { x: -200, y: 60 });
    expect(await box()).toEqual({ ...narrow, x: narrow.x - 200, y: narrow.y + 60 });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
