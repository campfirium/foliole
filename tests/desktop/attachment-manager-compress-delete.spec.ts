import fs from 'node:fs';
import path from 'node:path';

import type { ElectronApplication, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell, openSettingsCategory } from './harness/settings';

const NODE_ID = 'attachment-manager-compress';
const ARTIFACT_DIR = path.resolve('.tmp/artifacts/attachment-manager-compress-delete');

test('compresses a referenced image and permanently deletes an unreferenced file from Manage attachments', async ({ desktopApp, desktopWindow: page }, testInfo) => {
  test.info().annotations.push({ type: 'calibrated-ms', description: String(180_000) });
  await expectWorkspaceShell(page);
  const downloads = testInfo.outputPath('downloads');
  fs.mkdirSync(downloads, { recursive: true });
  await desktopApp.evaluate(({ app }, dir) => app.setPath('downloads', dir), downloads);
  const assetsDir = await resolveAssetsDir(desktopApp);
  const referenced = await seedReferencedImage(desktopApp, page);
  const unused = await writeUnusedImage(desktopApp, assetsDir);

  const manager = await openManager(page);
  await manager.getByRole('tab', { name: /^(Images|图片)/ }).click();
  await manager.getByRole('checkbox', { name: /^(Select|选择) (leaf\.png|Compress me.*)$/ }).click();
  await manager.getByRole('button', { name: /^(Compress…|压缩…)$/ }).click();
  const compress = page.getByRole('dialog', { name: /^(Compress 1 image|压缩 1 张图片)$/ });
  await compress.getByRole('button', { name: /^(Compress|压缩)$/ }).click();
  await expect(page.getByText(/^(Files compressed: 1|已压缩 1 个文件)$/)).toBeVisible({ timeout: 60_000 });
  await capture(page, 'compressed');
  await page.getByRole('button', { name: /^(Done|完成)$/ }).click();

  const document = await loadNodeDocument(page, NODE_ID);
  const compressedKey = /asset:\/\/([0-9a-f]{64}\.webp)/u.exec(document?.content ?? '')?.[1];
  expect(compressedKey, document?.content).toBeTruthy();
  expect(fs.existsSync(path.join(assetsDir, compressedKey!))).toBe(true);
  expect(fs.existsSync(path.join(assetsDir, referenced))).toBe(false);
  expect(fs.readdirSync(downloads, { recursive: true }).map(String).some((name) => name.endsWith('.png'))).toBe(true);

  await manager.getByRole('tab', { name: /^(Unreferenced|未引用)/ }).click();
  await manager.getByRole('checkbox', { name: /^(Select all|全选)$/ }).click();
  await manager.getByRole('button', { name: /^(Delete…|删除…)$/ }).click();
  const confirm = page.getByRole('dialog', { name: /^(Delete files \(1\)\?|删除 1 个文件？)$/ });
  await expect(confirm).toContainText(/(older backup|旧备份)/u);
  await capture(page, 'delete-confirm');
  await confirm.getByRole('button', { name: /^(Delete|删除)$/ }).click();
  await expect(page.getByText(/^(Deleted: 1\.|已删除 1 个)/u)).toBeVisible({ timeout: 30_000 });
  await capture(page, 'deleted');

  expect(fs.existsSync(path.join(assetsDir, unused))).toBe(false);
  expect(fs.existsSync(path.join(assetsDir, compressedKey!))).toBe(true);
  expect(fs.existsSync(`${assetsDir}.trash`) ? fs.readdirSync(`${assetsDir}.trash`) : []).toEqual([]);
});

async function openManager(page: Page) {
  const settings = await openSettingsCategory(page, 'Storage');
  await settings.getByRole('button', { name: /^(Manage attachments…|管理附件…)$/ }).click();
  const manager = page.getByRole('dialog', { name: /^(Manage attachments|管理附件)$/ });
  await expect(manager).toBeVisible();
  return manager;
}

async function capture(page: Page, name: string) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(ARTIFACT_DIR, `${process.platform}-${name}.png`) });
}

async function resolveAssetsDir(desktopApp: ElectronApplication) {
  return desktopApp.evaluate(async () => {
    const pathApi = process.getBuiltinModule('path')!;
    const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const connection = require(pathApi.join(process.cwd(), 'dist/electron/database/connection.js'));
    const { assetsDir } = await connection.runWithDatabaseConnectionOwner(() =>
      require(pathApi.join(process.cwd(), 'dist/electron/database/runtimeDataPaths.js')).resolveRuntimeDataPaths());
    return assetsDir as string;
  });
}

async function seedReferencedImage(desktopApp: ElectronApplication, page: Page) {
  const bytesBase64 = await desktopApp.evaluate(({ nativeImage }) => nativeImage
    .createFromPath(`${process.cwd()}/assets/brand/foliole-leaf-tight.png`)
    .resize({ width: 1600, height: 893 }).toPNG().toString('base64'));
  await page.evaluate(async (nodeId) => window.__folioleWorkspaceDebug?.seedNodes?.([
    { id: nodeId, kind: 'topic', title: 'Compress me', content: 'Before image' }
  ], { persist: true }), NODE_ID);
  await page.locator(`[role="treeitem"][data-node-id="${NODE_ID}"]`).click();
  await expect.poll(() => page.evaluate(() => window.__folioleDebug?.getEditorContent('prompt-editor'))).toBe('Before image');
  expect(await page.evaluate(() => window.__folioleDebug?.setEditorSelection('prompt-editor', 12, 12))).toBe(true);
  await page.locator('.prompt-editor-host .cm-content').evaluate((element, base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([bytes], 'leaf.png', { type: 'image/png' }));
    element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  }, bytesBase64);
  let key = '';
  await expect.poll(async () => {
    key = /asset:\/\/([0-9a-f]{64}\.png)/u.exec((await loadNodeDocument(page, NODE_ID))?.content ?? '')?.[1] ?? '';
    return key;
  }, { timeout: 15_000 }).not.toBe('');
  return key;
}

async function writeUnusedImage(desktopApp: ElectronApplication, assetsDir: string) {
  return desktopApp.evaluate(({ nativeImage }, dir) => {
    const pathApi = process.getBuiltinModule('path')!;
    const fs = process.getBuiltinModule('fs')!;
    const crypto = process.getBuiltinModule('crypto')!;
    const bytes = nativeImage.createFromPath(pathApi.join(process.cwd(), 'assets/brand/foliole-leaf-tight.png')).resize({ width: 97 }).toPNG();
    const key = `${crypto.createHash('sha256').update(bytes).digest('hex')}.png`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(pathApi.join(dir, key), bytes);
    return key;
  }, assetsDir);
}
