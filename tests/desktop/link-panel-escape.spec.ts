import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

test('Escape closes link panels one at a time wherever the focus is, and outside clicks keep them', async ({
  desktopApp, desktopWindow
}) => {
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<title>Page ${request.url}</title><input autofocus><p>Reference page</p>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const panels = desktopWindow.locator('webview');
  const openLink = async (name: string) => {
    await desktopWindow.locator(`[data-md-link-url="${origin}/${name}"]`).click();
  };
  const pressEscapeInPage = (name: string) => desktopApp.evaluate(({ webContents }, url) => {
    const guest = webContents.getAllWebContents().find((contents) => contents.getURL() === url);
    if (!guest) throw new Error(`No web page for ${url}`);
    guest.focus();
    guest.sendInputEvent({ keyCode: 'Escape', type: 'keyDown' });
    guest.sendInputEvent({ keyCode: 'Escape', type: 'keyUp' });
  }, `${origin}/${name}`);
  try {
    await expectWorkspaceShell(desktopWindow);
    await desktopWindow.evaluate(async (url) => {
      const api = window.__folioleWorkspaceDebug;
      await api?.seedNodes?.([{
        content: `# Escape fixture\n\n[One](${url}/one)\n\n[Two](${url}/two)\n\nBody text to edit.`,
        id: 'link-panel-escape', kind: 'topic', title: 'Escape fixture'
      }]);
      await api?.openNode?.('link-panel-escape');
    }, origin);

    await openLink('one');
    await expect(desktopWindow.getByRole('dialog', { name: 'Page /one' })).toBeVisible();
    await pressEscapeInPage('one');
    await expect(panels).toHaveCount(0);

    // Two pages open: the one opened last goes first, also when the older one has the focus.
    await openLink('one');
    await expect(desktopWindow.getByRole('dialog', { name: 'Page /one' })).toBeVisible();
    await desktopWindow.evaluate((url) => {
      document.querySelector<HTMLElement>(`[data-md-link-url="${url}"]`)?.click();
    }, `${origin}/two`);
    await expect(desktopWindow.getByRole('dialog', { name: 'Page /two' })).toBeVisible();
    await pressEscapeInPage('one');
    await expect(panels).toHaveCount(1);
    await expect(desktopWindow.getByRole('dialog', { name: 'Page /one' })).toBeVisible();

    // Working in the text keeps the page open. Escape then closes the page first and the caret stays.
    const editor = desktopWindow.locator('.cm-content').first();
    await editor.getByText('Body text to edit.').click({ position: { x: 10, y: 8 } });
    await expect(editor).toBeFocused();
    await expect(panels).toHaveCount(1);
    // A press within 100 ms of the last one counts as the same press.
    await desktopWindow.waitForTimeout(200);
    await desktopWindow.keyboard.press('Escape');
    await expect(panels).toHaveCount(0);
    await expect(editor).toBeFocused();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
