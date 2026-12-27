import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

/** Long enough for a panel that reloads on every address change to load many times over. */
const SETTLE_MS = 2_500;

/** A bot check puts a token of its own in the address and takes it out again while it runs. */
const CHECK_PAGE = `<title>Checking</title><button>Confirm you are human</button><script>
  const address = location.pathname;
  history.replaceState(null, '', address + '?token=' + Math.random());
  setTimeout(() => history.replaceState(null, '', address), 300);
</script>`;

test('a page that changes its own address or was redirected loads once in a link preview', async ({ desktopWindow }) => {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const path = (request.url ?? '').split('?')[0] ?? '';
    requests.push(path);
    if (path === '/moved') {
      response.writeHead(302, { Location: '/target' }).end();
      return;
    }
    response.setHeader('Content-Type', 'text/html');
    response.end(path === '/check' ? CHECK_PAGE : '<title>Target</title><button>Start</button>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const loads = (path: string) => requests.filter((entry) => entry === path).length;
  try {
    await expectWorkspaceShell(desktopWindow);
    await desktopWindow.evaluate(async (base) => {
      const api = window.__folioleWorkspaceDebug;
      await api?.seedNodes?.([{ content: `# Links\n\n[Check](${base}/check)\n\n[Moved](${base}/moved)`, id: 'address-page', kind: 'topic', title: 'Links' }]);
      await api?.openNode?.('address-page');
    }, origin);
    const panel = desktopWindow.getByRole('dialog').filter({ has: desktopWindow.locator('webview') });

    await desktopWindow.locator(`[data-md-link-url="${origin}/check"]`).click();
    await expect.poll(() => loads('/check')).toBeGreaterThan(0);
    await desktopWindow.waitForTimeout(SETTLE_MS);
    expect(loads('/check')).toBe(1);
    await mkdir('.tmp/artifacts/link-panel-address-change', { recursive: true });
    await desktopWindow.screenshot({ path: '.tmp/artifacts/link-panel-address-change/check.png' });
    await expect(panel.getByRole('status')).toHaveCount(0);
    await expect(panel.locator('webview')).toHaveAttribute('src', `${origin}/check`);

    await desktopWindow.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await desktopWindow.locator(`[data-md-link-url="${origin}/moved"]`).click();
    await expect.poll(() => loads('/target')).toBeGreaterThan(0);
    await desktopWindow.waitForTimeout(SETTLE_MS);
    expect(loads('/target')).toBe(1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
