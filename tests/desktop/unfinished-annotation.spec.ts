import type { Locator, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';
import { importPdf } from './pdf-image-excerpt-test-support';
import { createTwoColumnPdf } from './pdf-selection-two-column-fixture';

const TOPIC_ID = 'playwright-unfinished-annotation';
const OTHER_ID = 'playwright-unfinished-annotation-other';
const REPEATED = 'Intro. Same words. Middle. Same words. End.';
const SECOND = REPEATED.lastIndexOf('Same words');

async function seedTopics(page: Page) {
  await expectWorkspaceShell(page);
  await page.evaluate(async ({ content, otherId, topicId }) => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([
      { content, id: topicId, kind: 'topic', title: 'Annotation source' },
      { content: 'Other body', id: otherId, kind: 'topic', title: 'Other topic' }
    ]);
  }, { content: REPEATED, otherId: OTHER_ID, topicId: TOPIC_ID });
}

async function openNode(page: Page, nodeId: string) {
  await expect.poll(() => page.evaluate((id) => window.__folioleWorkspaceDebug?.openNode?.(id), nodeId)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId?.())).toBe(nodeId);
}

const noteBox = (page: Page) => page.getByPlaceholder(/Add an annotation|添加批注/);

async function writeNote(page: Page) {
  await page.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: /^(Add Annotation|添加批注|Annotate Selection|批注所选内容)$/ }).click();
  await noteBox(page).fill('Reader thought');
}

async function selectSecondOccurrence(page: Page) {
  await expect(page.locator('.prompt-editor-host .cm-content')).toContainText('Middle.');
  await expect.poll(() => page.evaluate(([from, to]) =>
    window.__folioleDebug?.setEditorSelection?.('prompt-editor', from!, to!) ?? false, [SECOND, SECOND + 10])).toBe(true);
  await page.locator('.prompt-editor-host .cm-content').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: rect.left + 120, clientY: rect.top + 20 }));
  });
}

/** Waits for the page to stop moving and enters it, so the PDF toolbar is out of the way of the drag. */
async function selectPdfLine(page: Page, line: Locator) {
  await page.getByRole('button', { name: /^(Custom fit|自定义适配)$/ }).click();
  await page.getByRole('button', { name: /^(Confirm|确认)$/ }).click();
  await page.getByRole('button', { name: /Set zoom level|设置缩放级别/ }).click();
  await page.getByRole('menuitem', { name: '100%' }).click();
  let previous = '';
  await expect.poll(async () => {
    const layout = JSON.stringify(await line.boundingBox());
    const stable = layout === previous;
    previous = layout;
    return stable;
  }, { intervals: [300] }).toBe(true);
  const box = (await line.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.click(box.x + 3, y);
  await page.mouse.move(box.x + 3, y + 25);
  await expect(page.getByTestId('pdf-document-toolbar')).toHaveAttribute('data-toolbar-visible', 'false');
  await page.mouse.move(box.x + 3, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 3, y, { steps: 10 });
  await page.mouse.up();
}

const annotations = (page: Page, parentId: string) => page.evaluate((id) => (window.__folioleWorkspaceDebug?.listNodes?.() ?? [])
  .map((node) => window.__folioleWorkspaceDebug?.getNode?.(node.id))
  .filter((node) => node?.parentNodeId === id)
  .map((node) => ({ content: node!.content, from: (node!.anchorLink as { locator?: { from: number } } | undefined)?.locator?.from, kind: node!.anchorLink?.kind })), parentId);

test('an annotation saves itself while it is written and stays on its passage', async ({ desktopWindow: page }) => {
  await seedTopics(page);
  await openNode(page, TOPIC_ID);
  await selectSecondOccurrence(page);
  await page.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: /^(Add Annotation|添加批注)$/ }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /^(Save|Cancel|保存|取消)$/ })).toHaveCount(0);
  const size = (await page.getByRole('dialog').boundingBox())!;
  await page.keyboard.type('Reader');
  await expect.poll(() => annotations(page, TOPIC_ID)).toEqual([{ content: 'Same words\n※ Reader', from: SECOND, kind: 'highlight' }]);
  await expect(noteBox(page)).toBeFocused();
  await page.keyboard.type(' thought');
  await expect(noteBox(page)).toHaveValue('Reader thought');
  expect(await page.getByRole('dialog').boundingBox()).toEqual(size);
  await page.screenshot({ path: '.tmp/artifacts/T1081/annotation-autosave.png' });

  await openNode(page, OTHER_ID);
  await expect(noteBox(page)).toHaveCount(0);
  await expect.poll(() => annotations(page, TOPIC_ID)).toEqual([{ content: 'Same words\n※ Reader thought', from: SECOND, kind: 'highlight' }]);

  await openNode(page, TOPIC_ID);
  await page.locator('.cm-md-highlight').first().click();
  await page.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: /^(Add Annotation|添加批注)$/ }).click();
  await expect(noteBox(page)).toHaveValue('Reader thought');
  await noteBox(page).press('End');
  await page.keyboard.type(' again');
  await expect.poll(async () => {
    const value = await noteBox(page).inputValue();
    if (value !== 'Reader thought') await page.keyboard.press('ControlOrMeta+z');
    return value;
  }).toBe('Reader thought');
  await noteBox(page).fill('');
  await page.keyboard.press('Escape');
  await expect.poll(() => annotations(page, TOPIC_ID)).toEqual([{ content: 'Same words', from: SECOND, kind: 'highlight' }]);
});

test('the toolbar keeps a written annotation when a cloze or highlight is asked for', async ({ desktopWindow: page }) => {
  await seedTopics(page);
  await openNode(page, TOPIC_ID);
  await selectSecondOccurrence(page);
  await writeNote(page);
  await page.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: 'Cloze' }).click();
  await expect(noteBox(page)).toHaveCount(0);
  await expect.poll(async () => (await annotations(page, TOPIC_ID)).map(({ from, kind }) => `${kind}:${from}`).sort())
    .toEqual([`cloze:${SECOND}`, `highlight:${SECOND}`]);
  expect((await annotations(page, TOPIC_ID)).find(({ kind }) => kind === 'highlight')?.content).toBe('Same words\n※ Reader thought');

  await openNode(page, OTHER_ID);
  await expect.poll(() => page.evaluate(() => window.__folioleDebug?.setEditorSelection?.('prompt-editor', 0, 5) ?? false)).toBe(true);
  await page.locator('.prompt-editor-host .cm-content').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: rect.left + 120, clientY: rect.top + 20 }));
  });
  await writeNote(page);
  await page.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: 'Highlight' }).click();
  await expect(noteBox(page)).toHaveCount(0);
  await expect.poll(() => annotations(page, OTHER_ID)).toEqual([{ content: 'Other\n※ Reader thought', from: 0, kind: 'highlight' }]);
});

test('a PDF annotation saves itself when another document is opened', async ({ desktopApp, desktopWindow: page }, testInfo) => {
  await seedTopics(page);
  const fixturePath = testInfo.outputPath('unfinished-annotation.pdf');
  createTwoColumnPdf(fixturePath);
  await page.getByRole('button', { name: /^(Exit Flow|退出 Flow)$/ }).click();
  const pdfId = await importPdf(desktopApp, page, fixturePath);
  const line = page.locator('.textLayer span').filter({ hasText: 'Boundary phrase begins' }).first();
  await expect(line).toBeVisible();
  await selectPdfLine(page, line);
  await writeNote(page);
  await expect(page.getByTestId('pdf-highlight-rect').first()).toBeVisible();
  await expect(noteBox(page)).toBeFocused();

  await openNode(page, OTHER_ID);
  await expect(noteBox(page)).toHaveCount(0);
  await openNode(page, pdfId);
  await expect(page.getByTestId('pdf-highlight-rect').first()).toBeVisible();
  const saved = await annotations(page, pdfId);
  expect(saved).toHaveLength(1);
  expect(saved[0]!.content).toMatch(/※ Reader thought$/);
});
