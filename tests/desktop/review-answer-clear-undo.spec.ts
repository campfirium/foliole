import fs from 'node:fs';

import type { ElectronApplication, Page } from '@playwright/test';

import { redoShortcut, undoShortcut } from './harness/contextualContentHistory';
import { resetDailyFlowGeneration } from './harness/dailyFlowGeneration';
import { expect, test } from './harness/fixtures';
import { createFormulaClozeAnchor, FORMULA } from './harness/formulaCloze';
import { expectWorkspaceShell } from './harness/settings';

const CARD_ID = 'answer-undo-card';

async function enterReview(page: Page, app: ElectronApplication, kind: 'formula' | 'image' | 'plain') {
  const bytesBase64 = fs.readFileSync('assets/brand/foliole-leaf-tight.png').toString('base64');
  await page.evaluate(() => localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  await page.evaluate(async ({ bytes, formula, formulaAnchor, id, kind: cardKind }) => {
    const debug = window.__folioleWorkspaceDebug!;
    const existing = await window.electronAPI!.invoke('load_workspace_snapshot', {});
    for (const node of Object.values(existing.nodesById)) {
      if (node.kind === 'topic' || node.kind === 'item') await debug.deleteNode(node.id);
    }
    await debug.seedNodes([{ id: 'answer-undo-source', kind: 'topic', title: 'Source', content: 'Source', priority: 9 }], { persist: true });
    let content = 'Question';
    let anchorLink = null;
    if (cardKind === 'formula') {
      content = formula;
      anchorLink = formulaAnchor;
    } else if (cardKind === 'image') {
      const attachmentId = await debug.importClipboardImageAttachment!({ bytesBase64: bytes, mimeType: 'image/png', nodeId: 'answer-undo-source' });
      content = `![Recall image](asset://${attachmentId}.png)`;
      anchorLink = { id: 'region-image', kind: 'cloze' as const, locator: { attachmentId: attachmentId!, x: 0.3, y: 0.3, width: 0.3, height: 0.2 } };
    }
    const review = { due: '2026-01-01T00:00:00.000Z', lastReviewAt: null, state: 0 as const,
      stability: 0, difficulty: 0, elapsedDays: 0, scheduledDays: 0, reps: 0, lapses: 0 };
    await debug.seedNodes([{ id, kind: 'item', parentNodeId: 'answer-undo-source', title: 'Card', content, review,
      reveal: cardKind === 'plain' ? 'Plain answer' : `${content}\n\nPlain answer`, ...(anchorLink ? { anchorLink } : {}) }], { persist: true });
  }, { bytes: bytesBase64, formula: FORMULA, formulaAnchor: createFormulaClozeAnchor(), id: CARD_ID, kind });
  await resetDailyFlowGeneration(app);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.getByRole('button', { name: /^Enter Flow$/ }).click();
  const current = () => page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);
  for (let step = 0; step < 5; step += 1) {
    await expect(page.getByRole('button', { name: /^(Show Answer|Reveal Answer|Next)$/ }).first()).toBeVisible();
    const before = await current();
    if (before === CARD_ID) break;
    await page.getByRole('button', { name: /^Next$/ }).click();
    await expect.poll(current).not.toBe(before);
  }
  await page.getByRole('button', { name: /^(Show Answer|Reveal Answer)$/ }).click();
}

const savedReveal = (page: Page) => page.evaluate(id => window.electronAPI!.invoke('load_workspace_snapshot', {})
  .then(snapshot => snapshot.nodesById[id]?.reveal ?? ''), CARD_ID);

for (const kind of ['plain', 'image', 'formula'] as const) {
  test(`restores a cleared ${kind} review answer with the first undo`, async ({ desktopWindow: page, desktopApp }) => {
    await enterReview(page, desktopApp, kind);
    const answer = page.locator('.document-panel-editor-stack [data-item-field="answer"] .cm-content');
    const failure = page.getByText(/(Undo|Redo) could not be applied\./);
    const original = await savedReveal(page);
    await expect(answer).toHaveText('Plain answer');

    // Both shortcuts follow their edit at once, before the editor has published its buffered input.
    await answer.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await expect(answer).toHaveText('');
    await page.keyboard.press(undoShortcut());
    await expect(answer).toHaveText('Plain answer');
    await expect(failure).toHaveCount(0);
    await expect.poll(() => savedReveal(page)).toBe(original);

    await page.keyboard.press(redoShortcut());
    await expect(answer).toHaveText('');
    await expect.poll(() => savedReveal(page)).toBe(original.replace('Plain answer', ''));
    await page.keyboard.press(undoShortcut());
    await expect(answer).toHaveText('Plain answer');

    await page.keyboard.press('End');
    await page.keyboard.type(' more');
    await page.keyboard.press(undoShortcut());
    await expect(answer).toHaveText('Plain answer');
    await page.keyboard.press(redoShortcut());
    await expect(answer).toHaveText('Plain answer more');
    await expect.poll(() => savedReveal(page)).toBe(`${original} more`);
    await expect(failure).toHaveCount(0);

    if (kind !== 'plain') return;
    const question = page.locator('.document-panel-editor-stack [data-item-field="question"] .cm-content');
    await question.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await expect(question).toHaveText('');
    await page.keyboard.press(undoShortcut());
    await expect(question).toHaveText('Question');
    await expect(answer).toHaveText('Plain answer more');
    await expect(failure).toHaveCount(0);
  });
}
