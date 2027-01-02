import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const LANGUAGES = [
  { code: 'en', connect: 'Connect folder', heading: 'External', menu: 'External folder settings…', table: 'Add folder' },
  { code: 'zh-Hans', connect: '连接文件夹', heading: '参考', menu: '参考文件夹设置…', table: '添加文件夹' }
] as const;

async function switchLanguage(page: Page, language: string) {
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
  test(`connecting a folder from the sidebar goes through External folders settings (${language.code})`, async ({ desktopWindow }, testInfo) => {
    await expectWorkspaceShell(desktopWindow);
    await switchLanguage(desktopWindow, language.code);
    const addFolder = desktopWindow.getByRole('button', { name: language.table, exact: true });
    const connectRow = desktopWindow.getByRole('treeitem', { name: language.connect, exact: true });

    await desktopWindow.getByRole('treeitem', { name: language.heading, exact: true }).click({ button: 'right' });
    await desktopWindow.getByRole('menuitem', { name: language.menu }).click();
    await expect(addFolder).toBeVisible();
    await desktopWindow.keyboard.press('Escape');
    await expect(addFolder).toBeHidden();

    await connectRow.click({ button: 'right' });
    await desktopWindow.getByRole('menuitem', { name: language.connect }).click();
    await expect(addFolder).toBeVisible();
    await desktopWindow.keyboard.press('Escape');
    await expect(addFolder).toBeHidden();

    await connectRow.click();
    await expect(addFolder).toBeVisible();
    await testInfo.attach(`external-folder-settings-${language.code}`, {
      body: await desktopWindow.screenshot({ path: testInfo.outputPath(`settings-${language.code}.png`) }),
      contentType: 'image/png'
    });
  });
}
