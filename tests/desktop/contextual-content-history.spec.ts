import path from 'node:path';
import process from 'node:process';

import {
  collectActiveEditorState,
  collectNode,
  CONTEXT_A_CONTENT,
  CONTEXT_A_ID,
  CONTEXT_B_CONTENT,
  CONTEXT_B_ID,
  EMPTY_CONTEXT_ID,
  focusEditor,
  focusWorkspace,
  importPdfThroughRuntime,
  insertEditorText,
  openNode,
  openPdfNode,
  PDF_HIGHLIGHT_TEXT,
  redoShortcut,
  seedContextualHistoryWorkspace,
  selectPdfHighlightText,
  undoShortcut,
  WORKSPACE_TARGET_ID
} from './harness/contextualContentHistory';
import {
  clickNativeHistoryCommand,
  createStructureTopic,
  exerciseStructureMoveHistory,
  pressWorkspaceHistory,
  readPersistedStructureOrder,
  readStructureHistory,
  seedStructureWorkspace
} from './harness/contextualWorkspaceHistory';
import { expect, test } from './harness/fixtures';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

const EVIDENCE_ROOT = path.resolve('.tmp/artifacts/desktop-acceptance');

// List state drops unopened bodies, so content assertions read the saved document.
async function readSavedContent(page: Parameters<typeof focusEditor>[0], nodeId: string) {
  return (await loadNodeDocument(page, nodeId))?.content;
}

async function pressUndo(page: Parameters<typeof focusEditor>[0]) {
  await page.keyboard.press(undoShortcut());
}

async function pressRedo(page: Parameters<typeof focusEditor>[0]) {
  await page.keyboard.press(redoShortcut());
}

async function exerciseImmediateMixedHistory(page: Parameters<typeof focusEditor>[0]) {
  const immediateText = '\nImmediate A edit';
  await insertEditorText(page, immediateText);
  const highlightId = await page.evaluate(async (parentNodeId) => (
    window.__folioleWorkspaceDebug?.createTextHighlightChild?.({
      anchorId: 'contextual-history-highlight',
      parentNodeId,
      text: 'Contextual history highlight'
    }) ?? null
  ), CONTEXT_A_ID);
  expect(highlightId).toBeTruthy();
  await expect.poll(() => collectNode(page, highlightId!)).toMatchObject({ trashed: false });

  await pressUndo(page);
  await expect.poll(() => collectNode(page, highlightId!)).toMatchObject({ trashed: true });
  await expect.poll(() => collectActiveEditorState(page, CONTEXT_A_ID)).toMatchObject({
    editorContent: `${CONTEXT_A_CONTENT}${immediateText}`,
    nodeContent: `${CONTEXT_A_CONTENT}${immediateText}`
  });
  await pressUndo(page);
  await expect.poll(() => collectActiveEditorState(page, CONTEXT_A_ID)).toMatchObject({
    editorContent: CONTEXT_A_CONTENT,
    nodeContent: CONTEXT_A_CONTENT
  });

  await pressRedo(page);
  await expect.poll(() => collectActiveEditorState(page, CONTEXT_A_ID)).toMatchObject({
    editorContent: `${CONTEXT_A_CONTENT}${immediateText}`,
    nodeContent: `${CONTEXT_A_CONTENT}${immediateText}`
  });
  await pressRedo(page);
  await expect.poll(() => collectNode(page, highlightId!)).toMatchObject({ trashed: false });
  return immediateText;
}

async function exerciseTopicPartition(page: Parameters<typeof focusEditor>[0], immediateText: string) {
  await insertEditorText(page, ' A-latest');
  await page.locator(`[role="treeitem"][data-node-id="${CONTEXT_B_ID}"]`).click();
  await expect.poll(() => collectActiveEditorState(page, CONTEXT_B_ID)).toMatchObject({
    editorContent: CONTEXT_B_CONTENT, nodeContent: CONTEXT_B_CONTENT
  });
  await insertEditorText(page, ' B-latest');
  await page.locator(`[role="treeitem"][data-node-id="${CONTEXT_A_ID}"]`).click();
  await expect.poll(() => collectActiveEditorState(page, CONTEXT_A_ID)).toMatchObject({
    editorContent: `${CONTEXT_A_CONTENT}${immediateText} A-latest`
  });
  await focusEditor(page);
  await pressUndo(page);
  await expect.poll(() => collectActiveEditorState(page, CONTEXT_B_ID)).toMatchObject({
    activeNodeId: CONTEXT_B_ID, editorContent: CONTEXT_B_CONTENT, nodeContent: CONTEXT_B_CONTENT
  });
  await expect.poll(async () => (await loadNodeDocument(page, CONTEXT_A_ID))?.content)
    .toBe(`${CONTEXT_A_CONTENT}${immediateText} A-latest`);
  await pressRedo(page);
  await expect.poll(() => collectActiveEditorState(page, CONTEXT_B_ID)).toMatchObject({
    editorContent: `${CONTEXT_B_CONTENT} B-latest`, nodeContent: `${CONTEXT_B_CONTENT} B-latest`
  });
}

async function exerciseOwnerRouting(page: Parameters<typeof focusEditor>[0]) {
  await page.evaluate(async (nodeId) => window.__folioleWorkspaceDebug?.deleteNode?.(nodeId), WORKSPACE_TARGET_ID);
  await expect.poll(() => collectNode(page, WORKSPACE_TARGET_ID)).toMatchObject({ trashed: true });
  await openNode(page, EMPTY_CONTEXT_ID);
  await focusEditor(page);
  await pressUndo(page);
  await expect.poll(() => collectNode(page, WORKSPACE_TARGET_ID)).toMatchObject({ trashed: false });
  await focusWorkspace(page);
  await pressRedo(page);
  await expect.poll(() => collectNode(page, WORKSPACE_TARGET_ID)).toMatchObject({ trashed: true });
}

test('routes mixed text, annotation and workspace history in actual global order', async ({ desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await seedContextualHistoryWorkspace(desktopWindow);
  const immediateText = await exerciseImmediateMixedHistory(desktopWindow);
  await exerciseTopicPartition(desktopWindow, immediateText);
  await exerciseOwnerRouting(desktopWindow);

  await desktopWindow.screenshot({
    path: path.join(EVIDENCE_ROOT, `${process.platform}-contextual-content-history-hidden-native.png`)
  });
});

test('undoes and redoes a PDF highlight through the current content owner', async ({ desktopApp, desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  const pdfNodeId = await importPdfThroughRuntime(desktopApp, desktopWindow);
  const pageInput = await openPdfNode(desktopWindow, pdfNodeId);
  await pageInput.fill('3');
  await pageInput.press('Enter');
  await expect(desktopWindow.getByRole('region', { name: /PDF reader panel|PDF 阅读器面板/ }))
    .toContainText('Foliole PDF User Journey Page 3 gamma keyword');

  await desktopWindow.getByText('Foliole PDF User Journey Page 3 gamma keyword').click();
  const beforeIds = await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.listNodes?.().map(({ id }) => id) ?? []);
  await selectPdfHighlightText(desktopWindow);
  await desktopWindow.getByRole('button', { name: /^(Highlight|高亮)$/ }).click();
  const highlightRect = desktopWindow.getByRole('region', { name: /PDF reader panel|PDF 阅读器面板/ })
    .getByTestId('pdf-highlight-rect').first();
  await expect(highlightRect).toBeVisible();
  const originalRect = await highlightRect.boundingBox();
  expect(originalRect).not.toBeNull();
  const highlightId = await desktopWindow.evaluate((existingIds) => (
    window.__folioleWorkspaceDebug?.listNodes?.().find(({ id }) => !existingIds.includes(id))?.id ?? null
  ), beforeIds);
  expect(highlightId).toBeTruthy();
  await expect.poll(() => desktopWindow.evaluate(() => (
    window.__folioleWorkspaceDebug?.getEditorOperationHistory?.().undoStack.at(-1) ?? null
  ))).toMatchObject({ nodeId: pdfNodeId, type: 'annotation.create' });

  await pressUndo(desktopWindow);
  await expect(highlightRect).toHaveCount(0);
  await expect(desktopWindow.getByRole('treeitem', { name: PDF_HIGHLIGHT_TEXT })).toHaveCount(0);
  await expect.poll(() => collectNode(desktopWindow, highlightId!)).toMatchObject({ trashed: true });

  await pressRedo(desktopWindow);
  await expect(highlightRect).toBeVisible();
  expect(await highlightRect.boundingBox()).toEqual(originalRect);
  await expect(desktopWindow.getByRole('treeitem', { name: PDF_HIGHLIGHT_TEXT })).toBeVisible();
  await expect.poll(() => collectNode(desktopWindow, highlightId!)).toMatchObject({ trashed: false });
  await pressUndo(desktopWindow);
  await pressRedo(desktopWindow);
  await expect(highlightRect).toBeVisible();
  expect(await highlightRect.boundingBox()).toEqual(originalRect);
  await expect.poll(() => collectNode(desktopWindow, highlightId!)).toMatchObject({ trashed: false });
  await desktopWindow.screenshot({
    path: path.join(EVIDENCE_ROOT, `${process.platform}-pdf-content-history-hidden-native.png`)
  });
});

test('keeps create, rename, move, and delete in one exact workspace history', async ({ desktopApp, desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  const targetId = await seedStructureWorkspace(desktopWindow);

  const createdId = await createStructureTopic(desktopWindow);
  expect(await readSavedContent(desktopWindow, createdId)).toBe('# Created structure topic');
  await expect.poll(() => readStructureHistory(desktopWindow)).toMatchObject({
    undoStack: [{ type: 'structure.create' }]
  });
  await pressWorkspaceHistory(desktopWindow, 'undo');
  await expect.poll(() => collectNode(desktopWindow, createdId)).toMatchObject({ trashed: true });
  await pressWorkspaceHistory(desktopWindow, 'redo');
  await expect.poll(() => collectNode(desktopWindow, createdId)).toMatchObject({ trashed: false });

  const originalTitle = (await collectNode(desktopWindow, createdId))?.title;
  expect(await desktopWindow.evaluate(([nodeId, title]) =>
    window.__folioleWorkspaceDebug?.updateNodeTitle?.(nodeId!, title!) ?? false,
  [createdId, 'Renamed Structure Topic'])).toBe(true);
  await expect.poll(() => readSavedContent(desktopWindow, createdId)).toBe('# Renamed Structure Topic');
  await clickNativeHistoryCommand(desktopApp, desktopWindow, 'app.undo');
  await expect.poll(() => collectNode(desktopWindow, createdId)).toMatchObject({ title: originalTitle });
  await expect.poll(() => readSavedContent(desktopWindow, createdId)).toBe('# Created structure topic');
  await clickNativeHistoryCommand(desktopApp, desktopWindow, 'app.redo');
  await expect.poll(() => collectNode(desktopWindow, createdId)).toMatchObject({ title: 'Renamed Structure Topic' });
  await expect.poll(() => readSavedContent(desktopWindow, createdId)).toBe('# Renamed Structure Topic');

  const movedPersistedOrder = await exerciseStructureMoveHistory(desktopWindow, createdId, targetId);
  await desktopWindow.evaluate(async (nodeId) => window.__folioleWorkspaceDebug?.deleteNode?.(nodeId), createdId);
  await expect.poll(() => collectNode(desktopWindow, createdId)).toMatchObject({ trashed: true });
  expect(await readPersistedStructureOrder(desktopWindow)).not.toContain(createdId);
  const undoMoveToTrash = desktopWindow.getByRole('button', { name: 'Restore last deleted item' });
  await expect(undoMoveToTrash).toBeVisible();
  await expect(desktopWindow.getByRole('status')).toHaveClass(/sr-only/);
  await expect(desktopWindow.getByTestId('app-runtime-notice')).toHaveCount(0);
  await undoMoveToTrash.hover();
  await expect(desktopWindow.getByRole('tooltip')).toContainText('Restore last deleted item');
  await desktopWindow.screenshot({
    path: path.join(EVIDENCE_ROOT, `${process.platform}-trash-contextual-undo-hidden-native.png`)
  });
  await undoMoveToTrash.click();
  await expect.poll(() => collectNode(desktopWindow, createdId)).toMatchObject({ trashed: false });
  await expect(undoMoveToTrash).toBeHidden();
  expect(await readPersistedStructureOrder(desktopWindow)).toEqual(movedPersistedOrder);
  expect(await readSavedContent(desktopWindow, createdId)).toBe('# Renamed Structure Topic');
  await openNode(desktopWindow, createdId);
  await expect.poll(() => collectActiveEditorState(desktopWindow, createdId)).toMatchObject({
    editorContent: '# Renamed Structure Topic', nodeContent: '# Renamed Structure Topic'
  });

  await desktopWindow.screenshot({
    path: path.join(EVIDENCE_ROOT, `${process.platform}-workspace-structure-history-hidden-native.png`)
  });
});
