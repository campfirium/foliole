import fs from 'node:fs';
import path from 'node:path';

import type { ElectronApplication, Page } from '@playwright/test';

import { undoShortcut } from './harness/contextualContentHistory';
import { resetDailyFlowGeneration } from './harness/dailyFlowGeneration';
import { expect, test } from './harness/fixtures';
import { createFormulaClozeAnchor, FORMULA } from './harness/formulaCloze';
import { expectWorkspaceShell } from './harness/settings';

const CARD_IDS = ['reveal-image', 'reveal-long', 'reveal-edited', 'reveal-formula', 'reveal-long-formula'] as const;
const LEAD = Array.from({ length: 40 }, (_, index) => `Lead paragraph ${index + 1}`).join('\n\n');

async function seedCards(page: Page, app: ElectronApplication) {
  await page.evaluate(() => localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  const bytesBase64 = fs.readFileSync('assets/brand/foliole-leaf-tight.png').toString('base64');
  await page.evaluate(async ({ bytes, formula, formulaAnchor, lead }) => {
    const debug = window.__folioleWorkspaceDebug!;
    const existing = await window.electronAPI!.invoke('load_workspace_snapshot', {});
    for (const node of Object.values(existing.nodesById)) {
      if (node.kind === 'topic' || node.kind === 'item') await debug.deleteNode(node.id);
    }
    await debug.seedNodes([{ id: 'reveal-source', kind: 'topic', title: 'Reveal source', content: 'Source', priority: 9 }], { persist: true });
    const attachmentId = await debug.importClipboardImageAttachment!({ bytesBase64: bytes, mimeType: 'image/png', nodeId: 'reveal-source' });
    if (!attachmentId) throw new Error('Missing image attachment');
    const image = `![Recall image](asset://${attachmentId}.png)`;
    const region = (id: string) => ({ id, kind: 'cloze' as const, locator: { attachmentId, x: 0.3, y: 0.3, width: 0.3, height: 0.2 } });
    const review = { due: '2026-01-01T00:00:00.000Z', lastReviewAt: null, state: 0 as const,
      stability: 0, difficulty: 0, elapsedDays: 0, scheduledDays: 0, reps: 0, lapses: 0 };
    const item = { kind: 'item' as const, parentNodeId: 'reveal-source', review };
    await debug.seedNodes([
      { ...item, id: 'reveal-image', title: 'Image', content: image, reveal: image, anchorLink: region('region-image') },
      { ...item, id: 'reveal-long', title: 'Long', content: `${lead}\n\n${image}`, reveal: image, anchorLink: region('region-long') },
      { ...item, id: 'reveal-edited', title: 'Edited', content: image, reveal: `${image}\n\nMy note`, anchorLink: region('region-edited') },
      { ...item, id: 'reveal-formula', title: 'Formula', content: formula, reveal: formula, anchorLink: formulaAnchor },
      { ...item, id: 'reveal-long-formula', title: 'Long formula', content: `${lead}\n\n${formula}`, reveal: formula, anchorLink: formulaAnchor }
    ], { persist: true });
  }, { bytes: bytesBase64, formula: FORMULA, formulaAnchor: createFormulaClozeAnchor(), lead: LEAD });
  await resetDailyFlowGeneration(app);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.getByRole('button', { name: /^Enter Flow$/ }).click();
}

const currentCard = (page: Page) => page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);

// Records every mask state the next card paints, so a one-frame leak of the covered content is caught.
async function watchMasks(page: Page) {
  await page.evaluate(() => {
    const target = window as typeof window & { revealLeaks?: string[]; revealWatch?: number };
    target.revealLeaks = [];
    if (target.revealWatch) cancelAnimationFrame(target.revealWatch);
    const sample = () => {
      const cardId = window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId;
      const answerShown = !Array.from(document.querySelectorAll('button')).some(button => /^(Show|Reveal) Answer$/.test(button.getAttribute('aria-label') ?? button.textContent?.trim() ?? ''));
      const open = document.querySelector('.prompt-editor-host [data-region-state="outlined"], .prompt-editor-host [data-md-formula-region-outlined="true"]');
      if (open && !answerShown) target.revealLeaks!.push(String(cardId));
      target.revealWatch = requestAnimationFrame(sample);
    };
    sample();
  });
}

async function reveal(page: Page) {
  await page.getByRole('button', { name: /^(Show Answer|Reveal Answer)$/ }).click();
  await expect(page.getByRole('button', { name: /^(Show Answer|Reveal Answer)$/ })).toHaveCount(0);
}

// The divider and an editable answer area always follow the question, without a second image or formula.
async function checkAnswerArea(page: Page, text: string) {
  const question = page.locator('.document-panel-editor-stack [data-item-field="question"]');
  const answer = page.locator('.document-panel-editor-stack [data-item-field="answer"]');
  await expect(answer).toBeInViewport();
  await expect(answer.locator('.cm-content')).toHaveText(text);
  await expect(answer.locator('.cm-md-image-widget, .cm-md-math-widget-block')).toHaveCount(0);
  return { answer, question };
}

async function writeAnswer(page: Page, cardId: string) {
  const { answer } = await checkAnswerArea(page, '');
  await answer.locator('.cm-content').click();
  const session = await page.context().newCDPSession(page);
  await session.send('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 });
  await session.send('Input.imeSetComposition', { text: 'ni hao', selectionStart: 6, selectionEnd: 6 });
  await session.send('Input.insertText', { text: '你好' });
  await page.keyboard.type(' world');
  await expect(answer.locator('.cm-content')).toHaveText('你好 world');
  const saved = () => page.evaluate(id => window.electronAPI!.invoke('load_workspace_snapshot', {})
    .then(snapshot => snapshot.nodesById[id]?.reveal ?? null), cardId);
  await expect.poll(saved).toMatch(/^(!\[Recall image\]\(asset:.*\)|\$\$[\s\S]*\$\$)\n\n你好 world$/);
  await page.keyboard.press(undoShortcut());
  await checkAnswerArea(page, '');
  await session.send('Input.imeSetComposition', { text: 'zai', selectionStart: 3, selectionEnd: 3 });
  await session.send('Input.insertText', { text: '再见' });
  await checkAnswerArea(page, '再见');
  await expect.poll(saved).toMatch(/\n\n再见$/);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await checkAnswerArea(page, '');
  await expect.poll(saved).toMatch(/(\)|\$\$)\n\n$/);
  await page.keyboard.type('Final');
  await expect.poll(saved).toMatch(/(\)|\$\$)\n\nFinal$/);
  await page.keyboard.press('Escape');
}

async function checkInPlace(page: Page, kind: 'image' | 'formula', output: string) {
  const prompt = page.locator('.prompt-editor-host');
  const visual = prompt.locator(kind === 'image' ? '.cm-md-image-element-block' : '.cm-md-math-widget-block').first();
  const mask = prompt.locator(kind === 'image' ? '.cm-md-image-cloze-region' : '.cm-md-formula-cloze-region').first();
  await page.waitForTimeout(400);
  await expect(mask).toBeVisible();
  await page.screenshot({ path: path.join(output, `${kind}-1-question.png`) });
  const before = await visual.boundingBox();
  await visual.evaluate(element => { (element as HTMLElement).dataset.revealProbe = 'same'; });
  await reveal(page);
  await expect(mask).toHaveAttribute('data-cloze-revealing', 'true');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(output, `${kind}-2-answer.png`) });
  expect(await visual.boundingBox()).toEqual(before);
  await expect(visual).toHaveAttribute('data-reveal-probe', 'same');
  await expect(page.locator(kind === 'image' ? '.cm-md-image-element-block:visible' : '.cm-md-math-widget-block:visible')).toHaveCount(1);
  const style = await mask.evaluate(element => {
    const { backgroundColor, borderStyle } = getComputedStyle(element);
    return { backgroundColor, borderStyle };
  });
  expect(style.borderStyle).toBe('dashed');
  const { answer } = await checkAnswerArea(page, '');
  const gap = (await answer.boundingBox())!.y - (before!.y + before!.height);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(80);
}

test('opens image and formula clozes in place during review', async ({ desktopWindow: page, desktopApp }) => {
  const output = path.resolve('.tmp/artifacts/T1052');
  fs.mkdirSync(output, { recursive: true });
  await seedCards(page, desktopApp);
  const seen = new Set<string>();
  for (let step = 0; step < 10 && seen.size < CARD_IDS.length; step += 1) {
    await expect(page.getByRole('button', { name: /^(Show Answer|Reveal Answer|Next)$/ }).first()).toBeVisible();
    const cardId = (await currentCard(page))!;
    if (!CARD_IDS.includes(cardId as typeof CARD_IDS[number])) {
      await page.getByRole('button', { name: /^Next$/ }).click();
      await expect.poll(() => currentCard(page)).not.toBe(cardId);
      continue;
    }
    seen.add(cardId);
    await watchMasks(page);
    if (cardId === 'reveal-edited') {
      await reveal(page);
      await page.waitForTimeout(400);
      await expect(page.locator('.cm-md-image-element-block:visible')).toHaveCount(1);
      await checkAnswerArea(page, 'My note');
      await page.screenshot({ path: path.join(output, 'edited-2-answer.png') });
    } else if (cardId === 'reveal-long') {
      await reveal(page);
      await expect(page.locator('.prompt-editor-host .cm-md-image-cloze-region').first()).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.cm-md-image-element-block:visible')).toHaveCount(1);
      await checkAnswerArea(page, '');
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(output, 'long-2-answer.png') });
    } else if (cardId === 'reveal-long-formula') {
      await reveal(page);
      await expect(page.locator('.prompt-editor-host .cm-md-formula-cloze-region').first()).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.cm-md-math-widget-block:visible')).toHaveCount(1);
      await checkAnswerArea(page, '');
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(output, 'long-formula-2-answer.png') });
    } else {
      await checkInPlace(page, cardId === 'reveal-image' ? 'image' : 'formula', output);
      await writeAnswer(page, cardId);
      await page.screenshot({ path: path.join(output, `${cardId}-3-written.png`) });
    }
    await page.getByRole('button', { name: /^Good/ }).click();
    if (seen.size < CARD_IDS.length) await expect.poll(() => currentCard(page)).not.toBe(cardId);
    expect(await page.evaluate(() => (window as typeof window & { revealLeaks?: string[] }).revealLeaks)).toEqual([]);
  }
  expect([...seen].sort()).toEqual([...CARD_IDS].sort());
});
