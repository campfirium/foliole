import fs from 'node:fs/promises';
import path from 'node:path';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

test('says which images a chosen Markdown file could not bring in and how to include them', async ({
  desktopApp, desktopWindow
}, testInfo) => {
  const artifacts = path.resolve('.tmp/artifacts/T903/missing');
  await fs.mkdir(artifacts, { recursive: true });
  const file = path.join(artifacts, 'missing-figures.md');
  await fs.writeFile(file, 'Body text.\n\n![One](images/lost%20one.png)\n\n![Two](images/lost-two.png)\n');
  await desktopWindow.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await desktopWindow.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await desktopApp.evaluate(({ dialog }, selectedFile) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selectedFile] });
  }, file);
  await desktopWindow.getByRole('button', { name: 'Import', exact: true }).click();

  const notice = desktopWindow.getByRole('dialog', { name: 'Some images were not imported' });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('missing-figures.md');
  await expect(notice).toContainText('images/lost one.png — not found');
  await expect(notice).toContainText('images/lost-two.png — not found');
  await expect(notice).toContainText('in one .zip');
  const screenshot = path.join(artifacts, 'missing-images-notice.png');
  await desktopWindow.screenshot({ path: screenshot });
  await testInfo.attach('missing-images-notice', { path: screenshot });
  await notice.getByRole('button', { name: 'Close' }).click();
  await expect(notice).toBeHidden();
});
