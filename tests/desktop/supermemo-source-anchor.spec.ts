import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { expect, test } from './harness/fixtures';
import { card, gradesStep, loadSource, openPreview, parameters, writeCollection, superMemoImportComplete, openSuperMemoUpdateReview, superMemoUpdateComplete } from './harness/superMemoImport';

const passage = 'A verified selection in the source article.';
const xml = `<SuperMemoCollection><Count>4</Count>
  <SuperMemoElement><ID>1</ID><Type>Topic</Type><Title>Source article</Title>
    <Content><Question><![CDATA[<p>${passage}</p><p><font style="background-color:#7be1e1">${passage}</font></p>]]></Question></Content></SuperMemoElement>
  ${card}
  <SuperMemoElement><ID>4</ID><Type>Topic</Type><Title>Directory topic</Title>
    <Content><Question>This topic discusses something else.</Question></Content>
    <SuperMemoElement><ID>3</ID><Type>Topic</Type><Title>Moved excerpt</Title>
      <Content><Question>${passage}</Question></Content></SuperMemoElement>
  </SuperMemoElement>
</SuperMemoCollection>`;

async function writeMovedExcerptCollection(directory: string, articleId = 1) {
  const initial = await writeCollection(directory, true);
  const info = path.join(directory, 'info');
  const elements = Buffer.alloc(4 * 118);
  initial.copy(elements);
  elements.writeUInt32LE(articleId, 2 * 118 + 93);
  const tree = Buffer.alloc(4 * 37);
  tree.writeInt32LE(4, 2 * 37 + 1);
  tree.writeInt32LE(3, 3 * 37 + 5);
  const repetitions = Buffer.alloc(4 * 4);
  (await readFile(path.join(info, 'repetitions.dat'))).copy(repetitions);
  await Promise.all([
    writeFile(path.join(info, 'contents.dat'), tree),
    writeFile(path.join(info, 'ElementInfo.dat'), elements),
    writeFile(path.join(info, 'repetitions.dat'), repetitions)
  ]);
}

test('previews the source tree, then imports a moved excerpt under its source article and renders its imported highlight', async ({ desktopWindow, desktopApp }, testInfo) => {
  const dialog = await openPreview(desktopWindow);
  const directory = testInfo.outputPath('source-anchor');
  await writeMovedExcerptCollection(directory);
  await loadSource(desktopApp, dialog, directory, xml);
  // The structure page mirrors the SuperMemo contents tree; the move to the source article happens on import.
  const topicButton = dialog.getByRole('button', { name: /^Directory topic.*#4$/ });
  await expect(topicButton).toBeVisible();
  const topicBranch = topicButton.locator('xpath=ancestor::li[1]');
  await topicBranch.getByRole('button', { name: /^(Expand #4|展开 #4)$/ }).click();
  await expect(topicBranch.getByRole('button', { name: /^Moved excerpt.*#3$/ })).toBeVisible();
  await dialog.getByRole('button', { name: /^(Under source Topic|归到来源文章) 2$/ }).click();
  await expect(dialog.getByRole('button', { name: /^Directory topic.*#4$/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: /^Moved excerpt.*#3$/ }).click();
  await expect(dialog.getByRole('region', { name: /^(Preview|预览)$/ })
    .getByText(/(Will be imported under its source Topic, Source article\.|导入后会归到来源文章 Source article 下。)/)).toBeVisible();
  await dialog.getByRole('button', { name: parameters }).click();
  await dialog.getByRole('button', { name: gradesStep }).click();
  await dialog.getByRole('button', { name: /^(Import|导入)$/ }).click();
  await expect(superMemoImportComplete(desktopWindow)).toBeVisible();
  expect(await desktopWindow.evaluate(async () => {
    const { nodesById } = await window.electronAPI!.invoke('load_workspace_snapshot');
    const excerpt = Object.values(nodesById).find(node => node.title === 'Moved excerpt');
    return excerpt?.parentNodeId ? nodesById[excerpt.parentNodeId]?.title : undefined;
  })).toBe('Source article');
  await superMemoImportComplete(desktopWindow).press('Escape');
  await desktopWindow.keyboard.press('Escape');
  await desktopWindow.getByRole('treeitem', { name: 'SuperMemo', exact: true }).click();
  await desktopWindow.getByRole('treeitem', { name: 'Source article', exact: true }).click();
  await expect(desktopWindow.locator('.prompt-editor-host .cm-md-highlight')).toHaveText(passage);
});

test('updates the same excerpt and restores its source highlight from the original export', async ({ desktopWindow, desktopApp }, testInfo) => {
  const dialog = await openPreview(desktopWindow);
  const directory = testInfo.outputPath('source-anchor-update');
  await writeMovedExcerptCollection(directory, 0);
  await loadSource(desktopApp, dialog, directory, xml);
  await dialog.getByRole('button', { name: parameters }).click();
  await dialog.getByRole('button', { name: gradesStep }).click();
  await dialog.getByRole('button', { name: /^(Import|导入)$/ }).click();
  await expect(superMemoImportComplete(desktopWindow)).toBeVisible();
  const readExcerpt = () => desktopWindow.evaluate(async () => {
    const snapshot = await window.electronAPI!.invoke('load_workspace_snapshot');
    return Object.values(snapshot.nodesById).find(node => node.title === 'Moved excerpt');
  });
  const before = await readExcerpt();
  expect(before?.id).toBeTruthy();
  expect(before?.anchorLink).toBeNull();
  await superMemoImportComplete(desktopWindow).press('Escape');

  await writeMovedExcerptCollection(directory);
  const update = await openPreview(desktopWindow);
  await loadSource(desktopApp, update, directory);
  const review = await openSuperMemoUpdateReview(update);
  await review.getByRole('button', { name: /^(Directory changes|目录位置变化)/ }).click();
  await expect(review.getByText(/^(Restore the text anchor|补回文字定位)$/)).toBeVisible();
  expect(await readExcerpt()).toEqual(before);
  await review.getByRole('button', { name: /^(Confirm Update|确认更新)$/ }).click();
  await expect(superMemoUpdateComplete(desktopWindow).getByText(/Restored 1 text anchors|已补回 1 处文字定位/)).toBeVisible();
  expect((await readExcerpt())?.id).toBe(before?.id);
  await superMemoUpdateComplete(desktopWindow).press('Escape');
  await desktopWindow.keyboard.press('Escape');
  await desktopWindow.getByRole('treeitem', { name: 'SuperMemo', exact: true }).click();
  await desktopWindow.getByRole('treeitem', { name: 'Source article', exact: true }).click();
  await expect(desktopWindow.locator('.prompt-editor-host .cm-md-highlight')).toHaveText(passage);
});
