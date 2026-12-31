import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsDialog } from './harness/settings';

test('opens every settings page in a library where nothing has been set', async ({ desktopWindow: page }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  let place = 'startup';
  page.on('pageerror', error => problems.push(`${place}: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') problems.push(`${place}: ${message.text()}`); });
  await expectWorkspaceShell(page);
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());

  const dialog = await openSettingsDialog(page);
  const categories = dialog.getByLabel('Settings categories').getByRole('button');
  const names = (await categories.allInnerTexts()).map(name => name.trim()).filter(Boolean);
  expect(names.length).toBeGreaterThan(15);
  for (const name of names) {
    place = name;
    await categories.getByText(name, { exact: true }).click();
    await expect(dialog.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
    // Give the page time to read its stored values, which is where an unset value can fail.
    await page.waitForTimeout(500);
    for (const alert of await dialog.getByRole('alert').allInnerTexts()) problems.push(`${place}: ${alert}`);
  }
  expect(problems).toEqual([]);
});
