import { redoShortcut, undoShortcut } from './harness/contextualContentHistory';
import { expect, test } from './harness/fixtures';
import {
  collectFormulaClozeDebugState,
  collectFormulaRegionState,
  dragFirstFormulaRowLeftRegion,
  dragFormulaClozeRegion,
  findFormulaClozeChildId,
  FORMULA,
  installFormulaClozeCreateEventCounter,
  MULTILINE_FORMULA,
  readFormulaClozeCreateEventCount,
  seedFormulaClozeWorkspace
} from './harness/formulaCloze';
import { loadWorkspaceSnapshot } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

async function openSeededFormulaParent(desktopWindow: Parameters<typeof seedFormulaClozeWorkspace>[0]) {
  await expectWorkspaceShell(desktopWindow);
  await seedFormulaClozeWorkspace(desktopWindow);
}

async function seedAndOpenFormulaDragParent(
  desktopWindow: Parameters<typeof seedFormulaClozeWorkspace>[0],
  formula: string,
  title: string
) {
  await desktopWindow.evaluate(async ({ formula: sourceFormula, title: nodeTitle }) => {
    const api = globalThis.window?.__folioleWorkspaceDebug;
    await api?.seedNodes?.([
      { content: sourceFormula, id: 'playwright-formula-drag-parent', kind: 'topic', title: nodeTitle }
    ]);
    await api?.openNode?.('playwright-formula-drag-parent');
  }, { formula, title });
  await expect.poll(() => desktopWindow.evaluate(() => globalThis.window?.__folioleWorkspaceDebug?.getActiveNodeId?.() ?? null))
    .toBe('playwright-formula-drag-parent');
}

async function openFormulaClozeChild(
  desktopWindow: Parameters<typeof seedFormulaClozeWorkspace>[0],
  childId: string | null
) {
  await desktopWindow.evaluate(async (nodeId) => {
    await globalThis.window?.__folioleWorkspaceDebug?.openNode?.(nodeId!);
  }, childId);
  await expect.poll(() => desktopWindow.evaluate(() => globalThis.window?.__folioleWorkspaceDebug?.getActiveNodeId?.() ?? null))
    .toBe(childId);
  await expect(desktopWindow.locator('.prompt-editor-host .cm-md-formula-cloze-region')).toHaveCount(1);
}

test('renders formula cloze outline on the parent and mask on the child', async ({ desktopWindow }, testInfo) => {
  await openSeededFormulaParent(desktopWindow);

  await expect.poll(() => desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId?.()))
    .toBe('playwright-formula-parent');
  await expect(desktopWindow.locator('.prompt-editor-host .cm-md-formula-cloze-region')).toHaveCount(1);
  await expect.poll(() => collectFormulaRegionState(desktopWindow)).toMatchObject({ hidden: 'false', outlined: 'true' });
  const parentState = await collectFormulaRegionState(desktopWindow);
  expect(parentState.outlined).toBe('true');
  expect(parentState.hidden).toBe('false');
  expect(parentState.width).toBeGreaterThan(8);
  expect(parentState.height).toBeGreaterThan(8);

  await desktopWindow.evaluate(async () => {
    await globalThis.window?.__folioleWorkspaceDebug?.openNode?.('playwright-formula-child');
  });
  await expect.poll(() => desktopWindow.evaluate(() => globalThis.window?.__folioleWorkspaceDebug?.getActiveNodeId?.() ?? null))
    .toBe('playwright-formula-child');
  await expect(desktopWindow.locator('.prompt-editor-host .cm-md-formula-cloze-region')).toHaveCount(1);
  await expect.poll(() => collectFormulaRegionState(desktopWindow)).toMatchObject({ hidden: 'true', outlined: 'false' });
  const childState = await collectFormulaRegionState(desktopWindow);
  await testInfo.attach('formula-cloze-region-state', {
    body: JSON.stringify({ childState, parentState }, null, 2),
    contentType: 'application/json'
  });

  expect(childState.hidden).toBe('true');
  expect(childState.outlined).toBe('false');
  expect(childState.opacity).toBe('1');
  expect(childState.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  expect(childState.width).toBeGreaterThan(8);
  expect(childState.height).toBeGreaterThan(8);
});

test('creates a formula cloze by dragging on the rendered formula and shows the mask', async ({ desktopWindow }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  await seedAndOpenFormulaDragParent(desktopWindow, FORMULA, 'Formula Drag Parent');

  await installFormulaClozeCreateEventCounter(desktopWindow);
  await desktopWindow.evaluate(async () => {
    await globalThis.window?.__folioleWorkspaceDebug?.openNode?.('playwright-formula-drag-parent');
  });
  await expect.poll(() => desktopWindow.evaluate(() => globalThis.window?.__folioleWorkspaceDebug?.getActiveNodeId?.() ?? null))
    .toBe('playwright-formula-drag-parent');
  await dragFormulaClozeRegion(desktopWindow);
  const createEventCount = await readFormulaClozeCreateEventCount(desktopWindow);
  await testInfo.attach('formula-cloze-create-event-count', {
    body: String(createEventCount),
    contentType: 'text/plain'
  });
  await testInfo.attach('formula-cloze-debug-state-after-drag', {
    body: JSON.stringify(await collectFormulaClozeDebugState(desktopWindow), null, 2),
    contentType: 'application/json'
  });
  await expect.poll(() => findFormulaClozeChildId(desktopWindow)).not.toBeNull();
  const parentState = await collectFormulaRegionState(desktopWindow);
  await testInfo.attach('formula-cloze-created-parent-state', {
    body: JSON.stringify({ parentState }, null, 2),
    contentType: 'application/json'
  });
  expect(parentState.outlined).toBe('true');
  expect(parentState.width).toBeGreaterThan(8);
  expect(parentState.height).toBeGreaterThan(8);

  const childId = await findFormulaClozeChildId(desktopWindow);
  await desktopWindow.evaluate(() => window.__folioleDebug?.setEditorSelection?.('prompt-editor', 0, 0));
  await desktopWindow.keyboard.press(undoShortcut());
  await expect.poll(async () => (await loadWorkspaceSnapshot(desktopWindow)).trashedNodeIds).toContain(childId);
  await desktopWindow.keyboard.press(redoShortcut());
  await expect.poll(async () => (await loadWorkspaceSnapshot(desktopWindow)).trashedNodeIds).not.toContain(childId);
  await openFormulaClozeChild(desktopWindow, childId);
  const childState = await collectFormulaRegionState(desktopWindow);
  await testInfo.attach('formula-cloze-drag-state', {
    body: JSON.stringify({ childId, childState, parentState }, null, 2),
    contentType: 'application/json'
  });

  expect(childState.hidden).toBe('true');
  expect(childState.opacity).toBe('1');
  expect(childState.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  expect(childState.width).toBeGreaterThan(8);
  expect(childState.height).toBeGreaterThan(8);
});

test('creates a row-sized formula cloze when dragging only one row of a multiline formula', async ({ desktopWindow }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  await seedAndOpenFormulaDragParent(desktopWindow, MULTILINE_FORMULA, 'Multiline Formula Parent');

  await installFormulaClozeCreateEventCounter(desktopWindow);
  await desktopWindow.evaluate(async () => {
    await globalThis.window?.__folioleWorkspaceDebug?.openNode?.('playwright-formula-drag-parent');
  });
  await expect.poll(() => desktopWindow.evaluate(() => globalThis.window?.__folioleWorkspaceDebug?.getActiveNodeId?.() ?? null))
    .toBe('playwright-formula-drag-parent');
  const widgetHeight = await dragFirstFormulaRowLeftRegion(desktopWindow);
  const createEventCount = await readFormulaClozeCreateEventCount(desktopWindow);
  await testInfo.attach('formula-cloze-multiline-create-event-count', {
    body: String(createEventCount),
    contentType: 'text/plain'
  });
  await testInfo.attach('formula-cloze-multiline-debug-state-after-drag', {
    body: JSON.stringify(await collectFormulaClozeDebugState(desktopWindow), null, 2),
    contentType: 'application/json'
  });
  await expect.poll(() => findFormulaClozeChildId(desktopWindow)).not.toBeNull();
  const parentState = await collectFormulaRegionState(desktopWindow);
  await testInfo.attach('formula-cloze-multiline-parent-state', {
    body: JSON.stringify({ parentState, widgetHeight }, null, 2),
    contentType: 'application/json'
  });
  expect(parentState.outlined).toBe('true');
  expect(parentState.height).toBeGreaterThan(8);
  expect(parentState.height).toBeLessThan(widgetHeight * 0.72);

  const childId = await findFormulaClozeChildId(desktopWindow);
  await openFormulaClozeChild(desktopWindow, childId);
  const childState = await collectFormulaRegionState(desktopWindow);
  await testInfo.attach('formula-cloze-multiline-child-state', {
    body: JSON.stringify({ childId, childState, widgetHeight }, null, 2),
    contentType: 'application/json'
  });

  expect(childState.hidden).toBe('true');
  expect(childState.opacity).toBe('1');
  expect(childState.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  expect(childState.height).toBeLessThan(widgetHeight * 0.72);
});

test('asks before a formula cloze takes a long topic and masks only the asked copy', async ({ desktopWindow }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  const tail = Array.from({ length: 12 }, (_, index) => `Context paragraph ${index + 1} keeps this topic long enough to matter.`).join('\n\n');
  const content = `${FORMULA}\n\nThe same formula again.\n\n${FORMULA}\n\n${tail}`;
  await desktopWindow.evaluate(async source => {
    const api = window.__folioleWorkspaceDebug;
    await api?.seedNodes?.([{ content: source, id: 'playwright-formula-drag-parent', kind: 'topic', title: 'Long Formula Parent' }]);
    await api?.openNode?.('playwright-formula-drag-parent');
  }, content);
  const formulas = desktopWindow.locator('.prompt-editor-host .cm-md-math-widget-block');
  await expect(formulas).toHaveCount(2);
  const question = desktopWindow.getByRole('dialog').filter({ has: desktopWindow.getByTestId('app-confirm-accept') });

  await dragFormulaClozeRegion(desktopWindow);
  await expect(question).toBeVisible();
  await testInfo.attach('long-cloze-question', { body: await desktopWindow.screenshot(), contentType: 'image/png' });
  await question.getByRole('button').first().click();
  await expect(question).toBeHidden();
  expect(await findFormulaClozeChildId(desktopWindow)).toBeNull();

  await dragFormulaClozeRegion(desktopWindow);
  await question.getByTestId('app-confirm-accept').click();
  await expect.poll(() => findFormulaClozeChildId(desktopWindow)).not.toBeNull();
  const childId = await findFormulaClozeChildId(desktopWindow);
  await openFormulaClozeChild(desktopWindow, childId);
  await expect(desktopWindow.locator('.prompt-editor-host').getByText('Context paragraph 1 keeps')).toBeVisible();
  await expect(formulas).toHaveCount(2);
  await expect(formulas.first().locator('[data-md-formula-region-hidden="true"]')).toHaveCount(1);
  await expect(formulas.nth(1).locator('.cm-md-formula-cloze-region')).toHaveCount(0);
  await testInfo.attach('long-formula-card', { body: await desktopWindow.screenshot(), contentType: 'image/png' });
});
