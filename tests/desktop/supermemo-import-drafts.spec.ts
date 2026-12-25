import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { Locator, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';
import { card, gradesStep, loadSource, openPreview, openSuperMemoUpdateReview, parameters, structureStep, writeCollection, superMemoImportComplete, superMemoUpdateComplete } from './harness/superMemoImport';

const emptyCard = '<SuperMemoElement><ID>3</ID><Type>Item</Type><Title>Empty example</Title></SuperMemoElement>';
const firstExport = `<SuperMemoCollection><Count>4</Count><SuperMemoElement>
  <ID>4</ID><Type>Topic</Type><Ordinal>0</Ordinal><Content><Question>Welcome sample</Question></Content><SuperMemoElement>
  <ID>1</ID><Type>Topic</Type><Title>Archive</Title>${card}${emptyCard}</SuperMemoElement></SuperMemoElement></SuperMemoCollection>`;
const secondExport = `<SuperMemoCollection><Count>1</Count>${card}</SuperMemoCollection>`;
// Reviewed far ahead of any run date, so recalculated dates stay in the weekly chart instead of the backlog.
const upcomingExport = secondExport.replaceAll('10.11.2026', '10.11.2031').replace('<Interval>300</Interval>', '<Interval>1</Interval>');
const alreadyDue = /^(Already due|已到期)$/;
const xmlOnly = /^(Showing the XML export\.|当前显示 XML 导出)/;

async function dismissLoadError(page: Page) {
  const notice = page.getByRole('region', { name: /^(Could not load SuperMemo|无法载入 SuperMemo)$/ });
  await notice.getByRole('button', { name: /^(Close|关闭)$/ }).click();
}

test('previews different XML exports and retains the conversion draft after dismissing the panel', async ({ desktopWindow, desktopApp }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  const dialog = await openPreview(desktopWindow);
  const preview = dialog.getByRole('region', { name: /^(Preview|预览)$/ });
  await expect(preview.getByText(/Choose a SuperMemo XML export|载入 SuperMemo 的 XML 导出/)).toHaveCount(0);
  const note = dialog.getByText(/Audio is not imported|音频不会导入/);
  await expect(preview.getByRole('note')).toHaveCount(0);
  const settingsBounds = await desktopWindow.locator('[data-settings-root-dialog]').boundingBox();
  expect(settingsBounds).not.toBeNull();
  expect(await dialog.boundingBox()).toEqual(settingsBounds);
  await desktopWindow.screenshot({ path: testInfo.outputPath('supermemo-converter-empty.png') });
  await dialog.getByRole('button', { name: gradesStep }).click();
  await expect(dialog.getByRole('heading', { name: gradesStep })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^(Import|导入)$/ })).toHaveCount(0);
  await loadSource(desktopApp, dialog, testInfo.outputPath('Learning'), firstExport);
  await expect(preview.getByText('Welcome sample', { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /Collection root.*#4|资料库根项.*#4|SuperMemo #4/i })).toBeVisible();
  await dialog.getByRole('button', { name: /^(Expand|展开) #1$/ }).click();
  await dialog.getByRole('button', { name: /^Card.*#2$/ }).click();
  await expect(preview.getByText('Question', { exact: true })).toBeVisible();
  await expect(preview.getByText('Answer', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: /^(Skipped 1|跳过 1)$/ }).click();
  await expect(dialog.getByRole('button', { name: /Empty example/ })).toBeVisible();
  await expect(preview.getByText(/Question and answer are empty|题面和答案均为空/)).toBeVisible();
  await dialog.getByRole('button', { name: parameters }).click();
  const slider = dialog.getByRole('slider');
  await expect(slider).toHaveValue('0');
  const backlog = dialog.getByRole('region', { name: alreadyDue });
  await expect(backlog).toContainText(/SuperMemo\s*0\s*→\s*(?:Adjusted|调整后)\s*0$/);
  await slider.press('End');
  await expect(slider).toHaveValue('100');
  await expect(backlog).toContainText(/SuperMemo\s*0\s*→\s*(?:Adjusted|调整后)\s*1/);
  await desktopWindow.mouse.click(3, 3);
  await expect(slider).toHaveValue('100');
  await desktopWindow.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(desktopWindow.getByRole('button', { name: /^(Start migration|开始迁移)$/ })).toBeVisible();
  await desktopWindow.keyboard.press('Escape');
  await expect(desktopWindow.getByRole('button', { name: /^(Start migration|开始迁移)$/ })).toBeHidden();
  const reopened = await openPreview(desktopWindow);
  await expect(reopened.getByRole('slider')).toHaveValue('100');
  await reopened.getByRole('button', { name: structureStep }).click();
  await expect(dialog.getByRole('button', { name: /Empty example/ })).toBeVisible();
  await expect(note).toHaveCount(0);
  const folder = path.resolve('.tmp/artifacts/T762/desktop');
  await mkdir(folder, { recursive: true });
  await dialog.screenshot({ path: path.join(folder, 'supermemo-preview.png') });
  const change = /^(Change XML|更换 XML)$/;
  await loadSource(desktopApp, dialog, testInfo.outputPath('Broken'), '<broken>', change);
  await dismissLoadError(desktopWindow);
  await expect(dialog.getByText(/[/\\]Learning\.xml$/)).toBeVisible();
  await loadSource(desktopApp, dialog, testInfo.outputPath('Other'), secondExport, change);
  await expect(dialog.getByText('Other', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^(Skipped 0|跳过 0)$/ })).toBeVisible();
  await dialog.getByRole('button', { name: parameters }).click();
  await expect(slider).toHaveValue('0');
});

test('pairs the selected collection and preserves XML preview after a mismatch', async ({ desktopWindow, desktopApp }, testInfo) => {
  const dialog = await openPreview(desktopWindow);
  const directory = testInfo.outputPath('collection');
  const elements = await writeCollection(directory, false);
  const info = path.join(directory, 'info');
  elements.writeUInt16LE(200, 118 + 16);
  await writeFile(path.join(info, 'ElementInfo.dat'), elements);
  await loadSource(desktopApp, dialog, directory, secondExport);
  await dialog.getByRole('button', { name: parameters }).click();
  await dialog.getByRole('button', { name: structureStep }).click();
  await expect(dialog.getByText(xmlOnly)).toBeVisible();
  elements.writeUInt16LE(300, 118 + 16);
  await writeFile(path.join(info, 'ElementInfo.dat'), elements);
  await loadSource(desktopApp, dialog, directory);
  await dialog.getByRole('button', { name: structureStep }).click();
  await expect(dialog.getByText(xmlOnly)).toHaveCount(0);
  await dialog.getByRole('button', { name: parameters }).click();
  await expect(dialog.getByRole('slider')).toHaveValue('0');
});

function readImportedTopicLocation(page: Page) {
  return page.evaluate(async () => {
    const snapshot = await window.electronAPI!.invoke('load_workspace_snapshot');
    const topic = Object.values(snapshot.nodesById).find(node => node.title === 'Imported map topic');
    return { nodeId: topic?.id, parentNodeId: topic?.parentNodeId };
  });
}

async function checkRestoredBatchWithoutSource(page: Page) {
  const restored = await openPreview(page);
  await restored.getByRole('button', { name: parameters }).click();
  await expect(restored.getByRole('slider')).toHaveValue('100');
  await restored.getByRole('button', { name: /^(Load data|载入数据)$/ }).click();
  await expect(restored.getByText(/[/\\]collection\.xml$/)).toBeVisible();
  await restored.press('Escape');
  await page.keyboard.press('Escape');
}

async function applyFirstReviewDatesToBatch(page: Page) {
  const dialog = await openPreview(page);
  await dialog.getByRole('button', { name: parameters }).click();
  await dialog.getByRole('slider').press('End');
  const review = await openSuperMemoUpdateReview(dialog);
  await expect(review.getByText(/0%.*100%/)).toBeVisible();
  await review.getByRole('button', { name: /^(Confirm Update|确认更新)$/i }).click();
  await expect(superMemoUpdateComplete(page)).toBeVisible();
  await superMemoUpdateComplete(page).press('Escape');
}

test('imports a Topic with an inline image and reopens a saved import batch', async ({ desktopWindow, desktopApp }, testInfo) => {
  const dialog = await openPreview(desktopWindow);
  const directory = testInfo.outputPath('collection');
  await writeCollection(directory, true);
  const imageBase64 = await desktopApp.evaluate(({ nativeImage }) =>
    nativeImage.createFromBitmap(Buffer.alloc(32 * 32 * 4, 255), { width: 32, height: 32 }).toPNG().toString('base64'));
  await writeFile(path.join(directory, 'map.png'), Buffer.from(imageBase64, 'base64'));
  const xml = `<SuperMemoCollection><Count>2</Count>
    <SuperMemoElement><ID>1</ID><Type>Topic</Type><Title>Imported map topic</Title>
    <Content><Question><![CDATA[Before <img alt="Map" src="map.png"> after. <img src="missing-map.png">]]></Question></Content>
    </SuperMemoElement>${card}</SuperMemoCollection>`;
  await loadSource(desktopApp, dialog, directory, xml);
  await expect(dialog.getByText(/2 local image references|本地图片引用 2 处/)).toHaveCount(0);
  await dialog.getByRole('button', { name: /^(Missing images 1|缺图 1)$/ }).click();
  await expect(dialog.getByText(/^(1 local image references cannot be imported|1 处本地图片引用无法导入)$/)).toBeVisible();
  await expect(dialog.getByText('missing-map.png', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: parameters }).click();
  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  await dialog.getByRole('button', { name: structureStep }).click();
  await desktopWindow.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  const activeDraft = await openPreview(desktopWindow);
  await expect(activeDraft.getByRole('button', { name: structureStep })).toHaveAttribute('aria-current', 'step');
  await dialog.screenshot({ path: '.tmp/artifacts/T762/desktop/supermemo-parameters.png' });
  await dialog.getByRole('button', { name: gradesStep }).click();
  await dialog.getByRole('button', { name: /^(Import|导入)$/ }).click();
  await expect(superMemoImportComplete(desktopWindow)).toBeVisible();
  await superMemoImportComplete(desktopWindow).press('Escape');
  await applyFirstReviewDatesToBatch(desktopWindow);
  await rm(directory, { recursive: true });
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await checkRestoredBatchWithoutSource(desktopWindow);
  const { nodeId, parentNodeId } = await readImportedTopicLocation(desktopWindow);
  const importedCard = await desktopWindow.evaluate(async () => {
    const snapshot = await window.electronAPI!.invoke('load_workspace_snapshot');
    return Object.values(snapshot.nodesById).find(node => node.title === 'Card');
  });
  expect(nodeId).toBeTruthy();
  expect(parentNodeId).toBeTruthy();
  expect(importedCard?.parentNodeId).toBe(parentNodeId);
  const cardDocument = await desktopWindow.evaluate(id => window.electronAPI!.invoke('load_node_document', { nodeId: id! }), importedCard?.id);
  // The sample has no SuperMemo references, so nothing is appended to the question.
  expect(cardDocument?.content).toBe('Question');
  expect(cardDocument?.reveal).toBe('Answer');
  await desktopWindow.evaluate(id => window.__folioleWorkspaceDebug!.openNode(id!), nodeId);
  await expect(desktopWindow.locator('.prompt-editor-host .cm-content')).toContainText('Before');
  const image = desktopWindow.getByRole('img', { name: 'Map', exact: true });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBe(32);
});

async function expectLastDueWeek(dialog: Locator, week: string) {
  await dialog.getByRole('button', { name: parameters }).click();
  await expect(dialog.getByRole('slider')).toHaveValue('100');
  await dialog.getByRole('group', { name: /^(First review due dates by calendar week|首次复习到期分布，按日历周汇总)/ }).press('End');
  const readout = dialog.getByRole('region', { name: /^(Upcoming|未来到期)$/ }).getByRole('status')
    .filter({ hasText: /Adjusted|调整后/ });
  await expect(readout).toContainText(week);
  await expect(readout).toContainText(/(?:Adjusted|调整后) 1/);
  await dialog.getByRole('button', { name: gradesStep }).click();
}

test('applies the grade mapping to the first review schedule and remembers it when reopened', async ({ desktopWindow, desktopApp }, testInfo) => {
  const dialog = await openPreview(desktopWindow);
  await loadSource(desktopApp, dialog, testInfo.outputPath('Grades'), upcomingExport);
  await dialog.getByRole('button', { name: parameters }).click();
  await dialog.getByRole('slider').press('End');
  const good = /^(SuperMemo grade 4 · Good|SuperMemo 评分 4 · 良好)$/;
  const easy = /^(SuperMemo grade 4 · Easy|SuperMemo 评分 4 · 简单)$/;
  const goodWeek = '2031-11-10 – 2031-11-16';
  const easyWeek = '2032-01-05 – 2032-01-11';
  await dialog.getByRole('button', { name: gradesStep }).click();
  const mapping = dialog.getByRole('region', { name: /^(Grade mapping|评分对应表)$/ });
  const defaults = ['Again|重来', 'Again|重来', 'Again|重来', 'Hard|困难', 'Good|良好', 'Easy|简单'];
  for (const [grade, rating] of defaults.entries()) {
    await expect(mapping.getByRole('button', {
      name: new RegExp(`^SuperMemo (grade|评分) ${grade} · (${rating})$`)
    })).toBeVisible();
  }
  await expectLastDueWeek(dialog, goodWeek);
  const trigger = dialog.getByRole('button', { name: good });
  await trigger.click();
  const menu = desktopWindow.getByRole('menu');
  await expect(menu.getByRole('menuitemradio', { name: /^(Good|良好)$/ })).toBeChecked();
  await desktopWindow.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await menu.getByRole('menuitemradio', { name: /^(Easy|简单)$/ }).click();
  await expect(dialog.getByRole('button', { name: easy })).toBeVisible();
  await expectLastDueWeek(dialog, easyWeek);
  await dialog.screenshot({ path: testInfo.outputPath('supermemo-grade-mapping.png') });
  await desktopWindow.setViewportSize({ width: 780, height: 840 });
  await dialog.screenshot({ path: testInfo.outputPath('supermemo-parameters-narrow.png') });
  await desktopWindow.setViewportSize({ width: 1600, height: 1000 });
  await dialog.press('Escape');

  const reopened = await openPreview(desktopWindow);
  await expect(reopened.getByRole('button', { name: easy })).toBeVisible();
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await openPreview(desktopWindow);
  await expect(dialog.getByRole('button', { name: easy })).toBeVisible();
  await expectLastDueWeek(dialog, easyWeek);
  await dialog.getByRole('button', { name: /^(Restore defaults|恢复默认)$/ }).click();
  await expect(dialog.getByRole('button', { name: good })).toBeVisible();
  await expectLastDueWeek(dialog, goodWeek);
});
