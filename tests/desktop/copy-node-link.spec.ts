import path from 'node:path';

import type { Page } from '@playwright/test';

import { runAgentCli } from '../../scripts/agent-control/foliole-agent.mjs';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const SHORTCUT = process.platform === 'darwin' ? 'Meta+Shift+C' : 'Control+Shift+C';
const COPY_LINK = /^(Copy Foliole Link|复制 Foliole 链接)$/;
const COPIED = /^(Foliole link copied\.|已复制 Foliole 链接)/;

async function openSeededTopic(page: Page, id: string, title: string, content: string) {
  await page.evaluate(async (node) => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([{ ...node, kind: 'topic' }]);
    await window.__folioleWorkspaceDebug?.openNode?.(node.id);
  }, { content, id, title });
  await expect(page.locator('.prompt-editor-host .cm-content')).toHaveText(content);
}

test('copies a link by shortcut and by menu that an agent can read back', async ({ desktopApp, desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  const userData = await desktopApp.evaluate(({ app }) => app.getPath('userData'));
  const descriptor = path.join(userData, 'cache', 'agent-control-session.json');
  const clipboard = () => desktopApp.evaluate((electron) => electron.clipboard.readText());
  const readBack = async (link: string) => {
    const result = await runAgentCli([
      'materials/read', '--descriptor', descriptor, '--id', link, '--content-mode', 'full'
    ]);
    return result.output;
  };
  const before = await clipboard();
  try {
    await openSeededTopic(desktopWindow, 'link-first', 'First linked topic', 'First linked body');
    await desktopWindow.locator('.prompt-editor-host .cm-content').click();
    await desktopWindow.keyboard.press(SHORTCUT);

    await expect.poll(clipboard).toBe('foliole://node/link-first');
    await expect(desktopWindow.getByText(COPIED)).toBeVisible();
    await expect.poll(() => readBack('foliole://node/link-first')).toMatchObject({
      material: { content: 'First linked body', id: 'link-first', title: 'First linked topic' }
    });

    await openSeededTopic(desktopWindow, 'link-second', 'Second linked topic', 'Second linked body');
    await desktopWindow.locator('[data-node-id="link-second"]').first().click({ button: 'right' });
    await desktopWindow.getByRole('menuitem', { name: COPY_LINK }).click();

    await expect.poll(clipboard).toBe('foliole://node/link-second');
    await expect.poll(() => readBack('foliole://node/link-second')).toMatchObject({
      material: { content: 'Second linked body', id: 'link-second' }
    });
  } finally {
    await desktopApp.evaluate((electron, text) => electron.clipboard.writeText(text), before);
  }
});
