import fs from 'node:fs';
import path from 'node:path';

import type { Page } from '@playwright/test';

import { getGuidedSampleRootTitles } from '../../lib/core/guidedSample/guidedSampleContent';

import { expect, test } from './harness/fixtures';
import { IMMERSIVE_READING_KEY } from './harness/immersiveReadingShortcut';
import { expectWorkspaceShell } from './harness/settings';
import { waitForStartupGuidedSample } from './harness/startupGuidedSample';

const output = path.resolve('.tmp/artifacts/f3-sequential-read-repair/native');

// Flow would otherwise start with the guided sample instead of the seeded topics.
async function openWithoutGuidedSample(page: Page) {
  await expectWorkspaceShell(page);
  await waitForStartupGuidedSample(page);
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  expect(await page.evaluate(async (titles) => {
    const api = window.__folioleWorkspaceDebug!;
    const root = api.listNodes().find((node) => titles.includes(node.title));
    return root ? api.deleteNode(root.id) : false;
  }, [...getGuidedSampleRootTitles()])).toBe(true);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
}

async function prepare(page: Page, atEnd: boolean) {
  await openWithoutGuidedSample(page);
  await page.evaluate(async () => {
    await window.__folioleWorkspaceDebug!.seedNodes([
      { id: 'read-seq-root', kind: 'folder', title: 'Sequential reading', content: '' },
      { id: 'read-seq-a', kind: 'topic', title: 'Chapter A', parentNodeId: 'read-seq-root',
        content: Array.from({ length: 100 }, (_, i) => `Paragraph ${i + 1}. Continue reading the chapter.`).join('\n\n') },
      { id: 'read-seq-b', kind: 'topic', title: 'Chapter B', content: 'Next chapter.', parentNodeId: 'read-seq-root' }
    ], { persist: true });
  });
  await page.locator('[data-node-id="read-seq-root"]').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Enable sequential reading/i }).click();
  await page.getByRole('button', { name: /^Enter Flow$/ }).click();
  const read = page.getByRole('button', { name: 'Read', exact: true });
  await expect(read).toBeVisible();
  await page.locator('.prompt-editor-host .cm-scroller').evaluate((element, end) => {
    element.scrollTop = end ? element.scrollHeight : 0;
    element.dispatchEvent(new Event('scroll'));
  }, atEnd);
  if (atEnd) await expect(read).toHaveAttribute('data-advance-ready', 'true');
  else await expect(read).not.toHaveAttribute('data-advance-ready', 'true');
}

async function snapshot(page: Page) {
  return page.evaluate(async () => {
    const api = window.__folioleWorkspaceDebug!;
    const disk = await window.electronAPI.invoke('load_workspace_snapshot', {});
    return { session: api.getReviewSession(),
      a: disk.nodesById['read-seq-a']?.reading, b: disk.nodesById['read-seq-b']?.reading };
  });
}

async function trigger(page: Page, entry: string) {
  if (entry === 'button') return page.getByRole('button', { name: 'Read', exact: true }).click();
  if (entry === 'keyboard') {
    await page.getByRole('button', { name: 'Read', exact: true }).focus();
    return page.keyboard.press('f');
  }
  await page.keyboard.press('Meta+Shift+P');
  const dialog = page.getByRole('dialog', { name: 'Command palette' });
  await dialog.getByRole('textbox', { name: 'Search commands' }).fill('Reading: Read');
  await dialog.getByRole('button', { name: 'Reading: Read', exact: true }).click();
  await expect(dialog).toBeHidden();
}

for (const entry of ['button', 'keyboard', 'palette']) {
  for (const atEnd of [false, true]) {
    test(`Read ${entry} ${atEnd ? 'at end releases next chapter' : 'before end keeps next chapter locked'}`, async ({ desktopWindow: page }) => {
      fs.mkdirSync(output, { recursive: true });
      await prepare(page, atEnd);
      const before = await snapshot(page);
      expect(before.session.currentNodeId).toBe('read-seq-a');
      expect(before.b?.state).toBe('locked');
      await page.screenshot({ path: path.join(output, `${entry}-${atEnd}-before.png`) });
      await trigger(page, entry);
      await expect.poll(async () => (await snapshot(page)).session.readTopicCount).toBe(1);
      const after = await snapshot(page);
      expect(after.a?.repetitionCount).toBe(1);
      expect(after.b?.repetitionCount).toBe(0);
      expect(after.b?.state).toBe(atEnd ? 'active' : 'locked');
      expect(after.session.currentNodeId).toBe(atEnd ? 'read-seq-b' : null);
      await page.screenshot({ path: path.join(output, `${entry}-${atEnd}-after.png`) });
      await page.reload();
      await expectWorkspaceShell(page);
      await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
      const reopened = await snapshot(page);
      expect({ a: reopened.a, b: reopened.b }).toEqual({ a: after.a, b: after.b });
      fs.writeFileSync(path.join(output, `${entry}-${atEnd}.json`), JSON.stringify({ before, after, hydrated: true }, null, 2));
    });
  }
}

test('an excerpt made in a book stays available and neither opens nor holds the next chapter', async ({ desktopWindow: page }) => {
  fs.mkdirSync(output, { recursive: true });
  await openWithoutGuidedSample(page);
  await page.evaluate(async () => {
    const chapter = (id: string, title: string) => ({ id, kind: 'topic' as const, title, parentNodeId: 'seq-book', content: `${title} text.` });
    await window.__folioleWorkspaceDebug!.seedNodes([
      { id: 'seq-shelf', kind: 'folder', title: 'Shelf', content: '' },
      { id: 'seq-book', kind: 'topic', title: 'Book', parentNodeId: 'seq-shelf', content: '' },
      chapter('seq-1', 'Chapter 1'), chapter('seq-2', 'Chapter 2'), chapter('seq-3', 'Chapter 3')
    ], { persist: true });
    window.__folioleWorkspaceDebug!.openNode('seq-1');
  });
  await page.locator('[data-node-id="seq-book"]').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Enable sequential reading/i }).click();
  const states = () => page.evaluate(async () => {
    const { nodesById } = await window.electronAPI.invoke('load_workspace_snapshot', {});
    const excerpt = Object.values(nodesById).find(node => node.parentNodeId === 'seq-1');
    return { excerpt: excerpt ? excerpt.reading?.state ?? 'none' : 'missing', two: nodesById['seq-2']?.reading?.state,
      three: nodesById['seq-3']?.reading?.state };
  });
  await expect.poll(states).toEqual({ excerpt: 'missing', two: 'locked', three: 'locked' });

  await page.evaluate(() => window.__folioleWorkspaceDebug!.openNode('seq-1'));
  await expect(page.locator('.prompt-editor-host')).toContainText('Chapter 1 text.');
  await page.keyboard.press(IMMERSIVE_READING_KEY);
  await expect.poll(() => page.evaluate(() => window.__folioleDebug?.setEditorSelection?.('prompt-editor', 0, 9) ?? false)).toBe(true);
  await page.locator('.prompt-editor-host .cm-content').evaluate((element) => (element as HTMLElement).blur());
  await page.keyboard.press('h');
  await expect.poll(async () => (await states()).excerpt).not.toBe('missing');
  await page.keyboard.press(IMMERSIVE_READING_KEY);

  // Turning the option off and on again recalculates the whole book.
  for (const name of [/Disable sequential reading/i, /Enable sequential reading/i]) {
    await page.locator('[data-node-id="seq-book"]').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name }).click();
  }
  await expect.poll(async () => (await states()).two).toBe('locked');
  expect((await states()).excerpt).not.toBe('locked');
  await page.screenshot({ path: path.join(output, 'book-excerpt-available.png') });

  await page.getByRole('button', { name: /^Enter Flow$/ }).click();
  const read = page.getByRole('button', { name: 'Read', exact: true });
  await expect(read).toHaveAttribute('data-advance-ready', 'true');
  const first = await page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);
  await read.click();
  await expect.poll(() => page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().readTopicCount)).toBe(1);
  // Whichever of the two came first, only the chapter opens Chapter 2.
  if (first !== 'seq-1') {
    expect((await states()).two).toBe('locked');
    await expect(read).toBeVisible();
    await read.click();
  }
  await expect.poll(async () => (await states()).two).toBe('active');
  expect(await states()).toMatchObject({ three: 'locked' });
  expect((await states()).excerpt).not.toBe('locked');
  await page.screenshot({ path: path.join(output, 'book-next-chapter.png') });
});
