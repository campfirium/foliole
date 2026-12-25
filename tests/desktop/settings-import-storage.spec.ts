import path from 'node:path';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsDialog } from './harness/settings';

const SCREENSHOT_PATH = path.join(process.cwd(), '.tmp/artifacts/settings-import-storage-hidden.png');

test('shows capture, import folders, web page rules and migration on the Import page', async ({ desktopWindow }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  const dialog = await openSettingsDialog(desktopWindow);
  await dialog.getByRole('button', { name: /^(Import|导入)$/ }).click();

  await expect(dialog.getByRole('heading', { level: 3 })).toHaveText([
    /^(Global capture|全局剪辑)$/,
    /^(Import folders|导入文件夹)$/,
    /^(Web page rules|网页抓取规则)$/,
    /^(Data migration|数据迁移)$/
  ]);
  await expect(dialog.getByRole('heading', { name: /^(Inbox folder|收件箱文件夹)$/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^(Open Import folder|打开导入文件夹)$/ })).toBeVisible();
  const screenshot = await dialog.screenshot({ path: SCREENSHOT_PATH });
  await testInfo.attach('settings-import-storage', {
    body: screenshot,
    contentType: 'image/png'
  });

  await dialog.getByRole('button', { name: /^(Storage|存储)$/ }).click();
  await expect(dialog.getByRole('heading', { name: /^(Storage locations|存储位置)$/ })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: /^(Inbox folder|收件箱文件夹)$/ })).toHaveCount(0);
});

test('groups Aide and external access in General settings', async ({ desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  const dialog = await openSettingsDialog(desktopWindow);
  await dialog.getByRole('button', { name: /^(General|通用)$/ }).click();

  const sectionHeadings = dialog.getByRole('heading', { level: 3 });
  await expect(sectionHeadings).toHaveText([
    /^(Language|语言)$/,
    /^(System|系统)$/,
    /^(Interface|界面)$/,
    /^(Search|搜索)$/,
    /^(External Markdown files|外部 Markdown 文件)$/,
    /^Foliole Aide$/,
    /^(External access|外部访问)$/
  ]);
  const aide = dialog.getByRole('region', { name: 'Foliole Aide' });
  await expect(aide.getByRole('heading', { name: /^(Aide settings|Aide 设置)$/ })).toBeVisible();
  await expect(aide.getByRole('button', { name: /^(Open|打开)$/ })).toBeEnabled();
  const external = dialog.getByRole('region', { name: /^(External access|外部访问)$/ });
  await expect(external.getByRole('heading', { name: 'Foliole CLI' })).toBeVisible();
  await expect(external.getByRole('switch', { name: /^(Allow learning progress imports|允许导入学习进度)$/ })).toBeVisible();
});
