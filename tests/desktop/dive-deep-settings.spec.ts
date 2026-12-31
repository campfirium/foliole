import fs from 'node:fs';
import path from 'node:path';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

test('sets and turns off Deep Dive for a Dive that never had a target date', async ({ desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());

  const dives = page.getByRole('tree', { name: 'Dive', exact: true });
  await dives.getByRole('treeitem', { name: 'Dive', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Create Dive' }).click();
  const input = page.getByRole('textbox', { name: 'Rename Untitled Dive' });
  await input.fill('Exam study');
  await input.press('Enter');
  const dive = dives.getByRole('treeitem', { name: 'Exam study', exact: true });
  await expect(dive).toBeVisible();

  const settings = page.getByRole('dialog', { name: 'Deep Dive' });
  const enabled = settings.getByRole('switch', { name: 'Deep Dive', exact: true });
  const date = settings.getByLabel('Target date', { exact: true });
  const save = settings.getByRole('button', { name: 'Save', exact: true });
  const openSettings = async () => {
    await dive.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Deep Dive' }).click();
    // The switch stays disabled until the stored target has been read.
    await expect(enabled).toBeEnabled();
  };

  await openSettings();
  await expect(enabled).not.toBeChecked();
  const output = path.resolve('.tmp/artifacts/T1127/self-check');
  fs.mkdirSync(output, { recursive: true });
  await page.screenshot({ path: path.join(output, 'settings-no-target.png') });
  await enabled.click();
  await date.fill('2030-01-15');
  await save.click();
  await expect(settings).toHaveCount(0);

  await openSettings();
  await expect(enabled).toBeChecked();
  await expect(date).toHaveValue('2030-01-15');
  await enabled.click();
  await save.click();
  await expect(settings).toHaveCount(0);

  await openSettings();
  await expect(enabled).not.toBeChecked();
});
