import type { ElectronApplication, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const MISSING = /^(The content this Foliole link points to is not in this library\.|资料库里找不到这个 Foliole 链接对应的内容。)$/;

/** Delivers a link the way macOS does when the user clicks one in another app. */
function openFromAnotherApp(desktopApp: ElectronApplication, link: string) {
  return desktopApp.evaluate(({ app }, url) => {
    app.emit('open-url', { preventDefault() {} }, url);
  }, link);
}

async function seedTopics(page: Page) {
  await page.evaluate(async () => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([
      { content: 'Start body', id: 'link-start', kind: 'topic', title: 'Start topic' },
      { content: 'Target body', id: 'link-target', kind: 'topic', title: 'Target topic' },
      { content: 'Back to foliole://node/link-start now', id: 'link-inside', kind: 'topic', title: 'Topic with a link' }
    ]);
    await window.__folioleWorkspaceDebug?.openNode?.('link-start');
  });
}

test('shows the content of a clicked link and stays put when it is missing', async ({ desktopApp, desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await seedTopics(desktopWindow);
  const editor = desktopWindow.locator('.prompt-editor-host .cm-content');
  await expect(editor).toHaveText('Start body');

  await openFromAnotherApp(desktopApp, 'foliole://node/link-target');
  await expect(editor).toHaveText('Target body');

  await openFromAnotherApp(desktopApp, 'foliole://node/not-here');
  await expect(desktopWindow.getByText(MISSING)).toBeVisible();
  await expect(editor).toHaveText('Target body');

  await openFromAnotherApp(desktopApp, 'foliole://node/link-inside');
  await expect(editor).toContainText('Back to');
  await editor.getByText('foliole://node/link-start').click({ modifiers: ['ControlOrMeta'] });
  await expect(editor).toHaveText('Start body');
});

test('opens a link that arrives while the workspace is still loading', async ({ desktopApp, desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await seedTopics(desktopWindow);
  await expect(desktopWindow.locator('.prompt-editor-host .cm-content')).toHaveText('Start body');

  await Promise.all([
    desktopWindow.reload(),
    desktopWindow.waitForEvent('framenavigated').then(() => openFromAnotherApp(desktopApp, 'foliole://node/link-target'))
  ]);
  await expect(desktopWindow.locator('.prompt-editor-host .cm-content')).toHaveText('Target body');
});
