import type { ElectronApplication, Page } from '@playwright/test';

import { undoShortcut } from './harness/contextualContentHistory';
import { resetDailyFlowGeneration } from './harness/dailyFlowGeneration';
import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

async function seedDive(page: Page) {
  await page.evaluate(async () => {
    window.localStorage.setItem('foliole-app-language', 'en');
    const workspace = window.__folioleWorkspaceDebug!;
    const existing = await window.electronAPI.invoke('load_workspace_snapshot', {});
    for (const node of Object.values(existing.nodesById)) {
      if (node.kind === 'topic' || node.kind === 'item') await workspace.deleteNode(node.id);
    }
    await workspace.seedNodes([
      { id: 'dive-source', kind: 'folder', title: 'Dive source', content: '' },
      { id: 'dive-one', kind: 'topic', title: 'Dive one', parentNodeId: 'dive-source', content: 'First body', priority: 0 },
      { id: 'dive-two', kind: 'topic', title: 'Dive two', parentNodeId: 'dive-source', content: 'Second body', priority: 1 }
    ], { persist: true });
  });
}

async function startDive(page: Page) {
  const dives = page.getByRole('tree', { name: 'Dive', exact: true });
  await dives.getByRole('treeitem', { name: 'Dive', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Create Dive' }).click();
  const input = page.getByRole('textbox', { name: 'Rename Untitled Dive' });
  await input.fill('Focused study');
  await input.press('Enter');
  await page.getByRole('treeitem', { name: 'Dive source', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add to Dive…' }).click();
  await page.getByRole('dialog', { name: 'Add to Dive' }).getByRole('button', { name: 'Focused study', exact: true }).click();
  await dives.getByRole('treeitem', { name: 'Focused study', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Start Dive', exact: true }).click();
}

async function openDive(desktopApp: ElectronApplication, page: Page) {
  await expectWorkspaceShell(page);
  await seedDive(page);
  await resetDailyFlowGeneration(desktopApp);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await startDive(page);
}

const currentCard = (page: Page) => page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);

test('postpones the current Topic in a Dive with the shortcut and moves on', async ({ desktopApp, desktopWindow: page }) => {
  await openDive(desktopApp, page);
  const current = () => currentCard(page);
  const nextAt = (id: string) => page.evaluate(async nodeId =>
    (await window.electronAPI.invoke('load_workspace_snapshot', {})).nodesById[nodeId]?.reading?.nextAt ?? null, id);
  await expect.poll(current).toMatch(/^dive-(one|two)$/);
  const first = (await current())!;
  const second = first === 'dive-one' ? 'dive-two' : 'dive-one';
  const dialog = page.getByRole('dialog', { name: 'Postpone Topic' });
  const openPostpone = () => page.keyboard.press(process.platform === 'darwin' ? 'Meta+j' : 'Control+j');

  await openPostpone();
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(current).toBe(second);
  expect(Date.parse((await nextAt(first))!)).toBeGreaterThan(Date.now() + 27 * 86_400_000);

  await openPostpone();
  await expect(dialog.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  await page.keyboard.press('2');
  await expect(dialog).toBeHidden();
  await expect.poll(current).toBeNull();
  await expect(page.getByRole('heading', { name: 'Dive Queue Clear' })).toBeVisible();
  expect(Date.parse((await nextAt(second))!)).toBeGreaterThan(Date.now() + 13 * 86_400_000);
});

for (const [name, state] of [['Dismiss topic', 'dismissed'], [/^Shelve/, 'shelved']] as const) {
  test(`leaves a Dive Topic ${state} from the menu and returns to it on undo`, async ({ desktopApp, desktopWindow: page }) => {
    await openDive(desktopApp, page);
    const current = () => currentCard(page);
    await expect.poll(current).toMatch(/^dive-(one|two)$/);
    const first = (await current())!;
    const title = first === 'dive-one' ? 'Dive one' : 'Dive two';

    await page.getByRole('treeitem', { name: title }).first().click({ button: 'right' });
    await page.getByRole('menuitem', { name }).click();
    await expect.poll(current).toBe(first === 'dive-one' ? 'dive-two' : 'dive-one');

    await page.keyboard.press(undoShortcut());
    await expect.poll(current).toBe(first);
    await page.getByRole('button', { name: 'Read', exact: true }).click();
    await expect.poll(current).toBe(first === 'dive-one' ? 'dive-two' : 'dive-one');
    expect(await page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().readTopicCount)).toBe(1);
  });
}
