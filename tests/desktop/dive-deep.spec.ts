import fs from 'node:fs';
import path from 'node:path';

import { undoShortcut } from './harness/contextualContentHistory';
import { resetDailyFlowGeneration } from './harness/dailyFlowGeneration';
import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

test('enters Deep Dive after the regular rounds and grades an item due on a coming day', async ({ desktopApp, desktopWindow: page }) => {
  const startedAt = Date.now();
  await expectWorkspaceShell(page);
  await seedDeepCards(page);
  await resetDailyFlowGeneration(desktopApp);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());

  const dive = await createExamDive(page);

  const current = () => page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);
  await dive.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Start Dive', exact: true }).click();
  await expect.poll(current).toBe('due-item');
  const toolbar = page.getByRole('group', { name: 'Flow toolbar' });
  await gradeGood(page);
  await expect.poll(current).toBeNull();
  const enter = toolbar.getByRole('button', { name: 'Deep Dive', exact: true });
  await expect(page.getByRole('heading', { name: 'Dive Queue Clear' })).toBeVisible();
  await expect(enter).toHaveCount(0);
  await toolbar.getByRole('button', { name: 'Continue', exact: true }).click();
  // The folder's own topic is today's remaining reading; the regular rounds end once it is read.
  await expect.poll(current).toBe('deep-topic');
  await toolbar.getByRole('button', { name: 'Read', exact: true }).click();
  await expect.poll(current).toBeNull();
  await expect(page.getByRole('heading', { name: 'Dive Clear for Now' })).toBeVisible();

  const output = path.resolve('.tmp/artifacts/T935-1-4');
  fs.mkdirSync(output, { recursive: true });
  await page.screenshot({ path: path.join(output, 'deep-checkpoint.png') });
  await enter.click();
  await expect.poll(current).toBe('tomorrow-item');
  await expect(toolbar.getByText('Deep Diving', { exact: true })).toBeVisible();
  const queue = page.getByRole('complementary', { name: 'Inspector' }).getByRole('list', { name: 'Flow items' });
  await expect(queue.getByRole('button', { name: 'Tomorrow item' })).toBeVisible();
  await expect(queue.getByRole('button', { name: 'Later item' })).toHaveCount(0);
  await page.screenshot({ path: path.join(output, 'deep-diving.png') });
  await finishDeepDiveWithOneUndo(page, current, output);

  const reviewed = await page.evaluate(async started => {
    const nodes = (await window.electronAPI.invoke('load_workspace_snapshot', {})).nodesById;
    return ['tomorrow-item', 'later-item'].map(id => Date.parse(nodes[id]!.review!.lastReviewAt!) >= started);
  }, startedAt);
  expect(reviewed).toEqual([true, true]);
});

test('serves a cloze made during an enabled Dive in the same day\'s regular rounds', async ({ desktopApp, desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await seedDeepCards(page);
  await resetDailyFlowGeneration(desktopApp);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());

  const dive = await createExamDive(page);
  const current = () => page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);
  await dive.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Start Dive', exact: true }).click();
  await expect.poll(current).toBe('due-item');
  // Made through the store, so the renderer has to know the Dive date to give it today as its first study day.
  const made = await page.evaluate(() => window.__folioleWorkspaceDebug!.createTextClozeChild(
    { parentNodeId: 'deep-topic', prompt: 'Made today question', answer: 'Made today answer', anchorId: 'made-today' }));
  expect(made).not.toBeNull();
  await expect.poll(() => page.evaluate(async id => {
    const due = (await window.electronAPI.invoke('load_workspace_snapshot', {})).nodesById[id]?.review?.due;
    return due ? Date.parse(due) <= Date.now() : false;
  }, made!)).toBe(true);

  const toolbar = page.getByRole('group', { name: 'Flow toolbar' });
  await gradeGood(page);
  await expect.poll(current).toBeNull();
  await toolbar.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect.poll(current).not.toBeNull();
  if (await current() === 'deep-topic') await toolbar.getByRole('button', { name: 'Read', exact: true }).click();
  await expect.poll(current).toBe(made);
});

test('reports a passed target date on the checkpoint and leads to the Dive settings', async ({ desktopApp, desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await seedDeepCards(page);
  await resetDailyFlowGeneration(desktopApp);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());

  const dive = await createExamDive(page, -3);
  const current = () => page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);
  await dive.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Start Dive', exact: true }).click();
  await expect.poll(current).toBe('due-item');
  const toolbar = page.getByRole('group', { name: 'Flow toolbar' });
  await gradeGood(page);
  await expect.poll(current).toBeNull();
  await toolbar.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect.poll(current).toBe('deep-topic');
  await toolbar.getByRole('button', { name: 'Read', exact: true }).click();
  await expect.poll(current).toBeNull();

  const notice = page.getByText('The target date has passed and Deep Dive has ended.', { exact: false });
  const enter = toolbar.getByRole('button', { name: 'Deep Dive', exact: true });
  await expect(notice).toBeVisible();
  await expect(enter).toHaveCount(0);
  const output = path.resolve('.tmp/artifacts/T935-1-6');
  fs.mkdirSync(output, { recursive: true });
  await page.screenshot({ path: path.join(output, 'expired-checkpoint.png') });

  const openSettings = () => page.getByRole('button', { name: 'Dive settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Exam study settings' });
  await openSettings();
  await settings.getByLabel('Target date', { exact: true }).fill(dateInDays(10));
  await settings.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(enter).toBeVisible();
  await expect(notice).toHaveCount(0);

  // The date passes again through the settings window, which the checkpoint no longer links to.
  await dive.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Dive settings' }).click();
  await settings.getByLabel('Target date', { exact: true }).fill(dateInDays(-3));
  await settings.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(notice).toBeVisible();
  await page.getByRole('button', { name: 'Clear date', exact: true }).click();
  await expect(notice).toHaveCount(0);
  await expect(enter).toHaveCount(0);
});

async function finishDeepDiveWithOneUndo(page: import('@playwright/test').Page, current: () => Promise<string | null>,
  output: string) {
  const toolbar = page.getByRole('group', { name: 'Flow toolbar' });
  await gradeGood(page);
  // The next coming day is taken as soon as the batch is done; undo steps back across that boundary.
  await expect.poll(current).toBe('later-item');
  await page.keyboard.press(undoShortcut());
  await expect.poll(current).toBe('tomorrow-item');
  await expect(toolbar.getByText('Deep Diving', { exact: true })).toBeVisible();
  await gradeGood(page);
  await expect.poll(current).toBe('later-item');
  await gradeGood(page);
  await expect.poll(current).toBeNull();
  await expect(page.getByRole('heading', { name: 'Deep Dive Complete for Today' })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Deep Dive', exact: true })).toHaveCount(0);
  await expect(toolbar.getByText('Deep Diving', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: path.join(output, 'deep-complete.png') });
}

async function createExamDive(page: import('@playwright/test').Page, targetInDays = 10) {
  const dives = page.getByRole('tree', { name: 'Dive', exact: true });
  await dives.getByRole('treeitem', { name: 'Dive', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Create Dive' }).click();
  const input = page.getByRole('textbox', { name: 'Rename Untitled Dive' });
  await input.fill('Exam study');
  await input.press('Enter');
  const dive = dives.getByRole('treeitem', { name: 'Exam study', exact: true });
  await expect(dive).toBeVisible();
  await page.getByRole('treeitem', { name: 'Deep source', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add to Dive…' }).click();
  await page.getByRole('dialog', { name: 'Add to Dive' }).getByRole('button', { name: 'Exam study', exact: true }).click();
  await saveTarget(page, targetInDays);
  return dive;
}

async function gradeGood(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: /^(Show Answer|Reveal Answer)$/ }).click();
  await page.getByRole('button', { name: 'Good', exact: true }).click();
}

function dateInDays(days: number) {
  const date = new Date(Date.now() + days * 86_400_000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function saveTarget(page: import('@playwright/test').Page, days: number) {
  await expect.poll(() => page.evaluate(async () => {
    const dives = await window.electronAPI.invoke('list_dives', {}) as { id: string; sourceIds?: string[] }[];
    return dives.length;
  })).toBe(1);
  await page.evaluate(async targetDate => {
    const [dive] = await window.electronAPI.invoke('list_dives', {}) as { id: string }[];
    await window.electronAPI.invoke('save_dive_target', { diveId: dive!.id, target: { targetDate, leadDays: 21 } });
  }, dateInDays(days));
}

async function seedDeepCards(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    window.localStorage.setItem('foliole-app-language', 'en');
    const workspace = window.__folioleWorkspaceDebug!;
    const existing = await window.electronAPI.invoke('load_workspace_snapshot', {});
    for (const node of Object.values(existing.nodesById)) {
      if (node.kind === 'topic' || node.kind === 'item') await workspace.deleteNode(node.id);
    }
    const day = 86_400_000;
    const review = (offsetDays: number) => ({ due: new Date(Date.now() + offsetDays * day).toISOString(),
      lastReviewAt: new Date(Date.now() - 20 * day).toISOString(), state: 2 as const,
      stability: 20, difficulty: 5, elapsedDays: 10, scheduledDays: 20, reps: 3, lapses: 0 });
    // Undo rebuilds a card from its review history, so the coming cards carry only a first scheduled time.
    const unreviewed = (offsetDays: number) => ({ ...review(offsetDays), lastReviewAt: null, state: 0 as const,
      stability: 0, difficulty: 0, elapsedDays: 0, scheduledDays: 0, reps: 0 });
    const item = (id: string, title: string, offsetDays: number) => ({ id, kind: 'item' as const, title,
      parentNodeId: 'deep-topic', content: `${title} question`, reveal: `${title} answer`,
      review: offsetDays < 0 ? review(offsetDays) : unreviewed(offsetDays) });
    await workspace.seedNodes([
      { id: 'deep-source', kind: 'folder', title: 'Deep source', content: '' },
      { id: 'deep-topic', kind: 'topic', title: 'Deep topic', parentNodeId: 'deep-source', content: '' },
      item('due-item', 'Due item', -2), item('tomorrow-item', 'Tomorrow item', 1), item('later-item', 'Later item', 5)
    ], { persist: true });
  });
}
