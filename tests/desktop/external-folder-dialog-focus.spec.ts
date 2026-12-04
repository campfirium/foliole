import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const LANGUAGES = ['en', 'zh-Hans'] as const;

async function switchLanguage(page: Page, language: (typeof LANGUAGES)[number]) {
  await page.evaluate(async (language) => {
    const settings = (await window.electronAPI?.invoke('load_app_settings_state', {})) ?? {};
    await window.electronAPI?.invoke('save_app_settings_state', {
      settings: { ...settings, 'foliole-app-language': language }
    });
    window.localStorage.setItem('foliole-app-language', language);
  }, language);
  await page.reload();
  await expectWorkspaceShell(page);
}

for (const language of LANGUAGES) {
  test(`external folder setup dialog opens without an initial button focus ring (${language})`, async ({ desktopWindow }, testInfo) => {
    await expectWorkspaceShell(desktopWindow);
    await switchLanguage(desktopWindow, language);

    await desktopWindow.getByRole('treeitem', { name: /^(Connect folder|连接文件夹)$/ }).click();

    const dialog = desktopWindow.getByRole('dialog', { name: /^(Connect an external folder|连接外部文件夹)$/ });
    await expect(dialog).toBeVisible();
    const cancelButton = dialog.getByRole('button', { name: /^(Cancel|取消)$/ });
    await expect(cancelButton).toBeVisible();

    await expect
      .poll(() =>
        cancelButton.evaluate((button) => {
          const styles = window.getComputedStyle(button);
          return {
            active: document.activeElement === button,
            boxShadow: styles.boxShadow,
            outlineStyle: styles.outlineStyle,
            outlineWidth: styles.outlineWidth
          };
        })
      )
      .toMatchObject({
        active: false,
        boxShadow: 'none',
        outlineStyle: 'none',
        outlineWidth: '0px'
      });

    const screenshot = await dialog.screenshot({
      path: `.tmp/artifacts/T933-6/external-folder-dialog-initial-focus-${language}.png`
    });
    await testInfo.attach(`external-folder-dialog-initial-focus-${language}`, {
      body: screenshot,
      contentType: 'image/png'
    });
  });
}
