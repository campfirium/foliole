import fs from 'node:fs/promises';
import path from 'node:path';

import { createTestZip } from '../../electron/ipc/testZipBuilder';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

test('imports every Markdown file of a chosen package with the images packed beside it', async ({
  desktopApp, desktopWindow
}, testInfo) => {
  const artifacts = path.resolve('.tmp/artifacts/T903');
  await fs.mkdir(artifacts, { recursive: true });
  const png = Buffer.from(await desktopApp.evaluate(({ nativeImage }) =>
    nativeImage.createFromBitmap(Buffer.alloc(320 * 240 * 4, 160), { width: 320, height: 240 })
      .toPNG().toString('base64')), 'base64');
  const file = path.join(artifacts, 'zip-book.zip');
  await fs.writeFile(file, createTestZip([
    { name: 'book/zip-first.md', content: 'First chapter.\n\n![First figure](images/figure%20one.png)\n' },
    { name: 'book/zip-second.md', content: 'Second chapter.\n\n<img src="images/figure one.png" alt="Second figure">\n' },
    { name: 'book/images/figure one.png', content: png, compression: 'deflate' }
  ]));
  await desktopWindow.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await desktopWindow.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await desktopApp.evaluate(({ dialog }, selectedFile) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selectedFile] });
  }, file);
  await desktopWindow.getByRole('button', { name: 'Import', exact: true }).click();
  const runs = () => desktopWindow.evaluate(async () =>
    (await window.electronAPI!.invoke('load_import_overview', {})).recent_runs
      .filter((run) => run.source_name.startsWith('zip-')));
  await expect.poll(async () => (await runs()).length).toBe(2);

  const editor = desktopWindow.locator('.prompt-editor-host .cm-content');
  const figures = [
    { source: 'zip-first.md', body: 'First chapter.', alt: 'First figure' },
    { source: 'zip-second.md', body: 'Second chapter.', alt: 'Second figure' }
  ];
  const imported = await runs();
  // Both topics reach the open workspace without a reload.
  for (const run of imported) {
    expect(run.result_status).toBe('imported');
    await expect.poll(() => desktopWindow.evaluate((id) =>
      Boolean(window.__folioleWorkspaceDebug?.getNode(id!)), run.node_id)).toBe(true);
  }
  for (const figure of figures) {
    const nodeId = imported.find((run) => run.source_name === figure.source)!.node_id!;
    expect(await desktopWindow.evaluate((id) => window.__folioleWorkspaceDebug!.openNode(id), nodeId)).toBe(true);
    await expect(editor).toContainText(figure.body);
    const image = desktopWindow.getByRole('img', { name: figure.alt, exact: true });
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(320);
    await desktopWindow.locator('.prompt-editor-host .cm-md-image-surface-block', { has: image })
      .click({ button: 'right' });
    await expect(desktopWindow.getByRole('menuitem', { name: 'Excerpt image' })).toBeVisible();
    await desktopWindow.keyboard.press('Escape');
  }
  const screenshot = path.join(artifacts, 'markdown-zip-import.png');
  await desktopWindow.screenshot({ path: screenshot });
  await testInfo.attach('markdown-zip-import', { path: screenshot });
});
