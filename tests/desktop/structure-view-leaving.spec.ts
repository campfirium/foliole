import { type Page } from '@playwright/test';

import { resetDailyFlowGeneration } from './harness/dailyFlowGeneration';
import { expect, test, type DesktopSession } from './harness/fixtures';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

const TOPIC_ID = 'structure-leaving-topic';
const FLOW_ID = 'structure-leaving-flow';
const CONTENT = '# Article\n\n## Chapter\n\nOpening\n\n### First\n\nBody\n\n### Second\n\nEnd';
const EDITED = CONTENT.replace('Body', 'Body typed');
const activeNodeId = (page: Page) => page.evaluate(() => window.__folioleWorkspaceDebug!.getActiveNodeId());

async function openEditedCard(page: Page) {
  await page.evaluate(async id => { await window.__folioleWorkspaceDebug!.openNode(id); }, TOPIC_ID);
  await expect.poll(() => activeNodeId(page)).toBe(TOPIC_ID);
  await expect(page.locator('.prompt-editor-host .cm-content')).toContainText('Opening');
  await page.evaluate(() => window.dispatchEvent(new Event('foliole:structure-view-toggle')));
  const board = page.getByRole('region', { name: 'Structure', exact: true });
  await board.getByText(/^Body/).click();
  const editor = board.locator('.structure-editor .cm-content');
  await expect(editor).toBeFocused();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText(' typed');
  await expect(editor).toContainText('Body typed');
  return board;
}

async function seedTopics(app: DesktopSession['electronApp'], page: Page) {
  await expectWorkspaceShell(page);
  await page.evaluate(async ({ content, flowId, id }) => {
    window.localStorage.setItem('foliole-app-language', 'en');
    window.localStorage.setItem('foliole-experimental-features', '["structureView"]');
    const snapshot = await window.electronAPI.invoke('load_workspace_snapshot', {});
    for (const node of Object.values(snapshot.nodesById)) {
      if (node.kind === 'topic' || node.kind === 'item') await window.__folioleWorkspaceDebug!.deleteNode(node.id);
    }
    await window.__folioleWorkspaceDebug!.seedNodes([
      { content: 'Flow text', id: flowId, kind: 'topic', title: 'Flow topic' },
      { content, id, kind: 'topic', title: 'Article' }
    ], { persist: true });
  }, { content: CONTENT, flowId: FLOW_ID, id: TOPIC_ID });
  await resetDailyFlowGeneration(app);
  await page.reload();
  await expectWorkspaceShell(page);
}

const savedContent = async (page: Page) => (await loadNodeDocument(page, TOPIC_ID))?.content;

test('keeps the words typed on a card when a shortcut opens Feed', async ({ desktopApp, desktopWindow: page }) => {
  await seedTopics(desktopApp, page);
  const board = await openEditedCard(page);
  await page.keyboard.press('ControlOrMeta+2');
  await expect(page.getByTestId('feed-view')).toBeVisible();
  await expect(board).toHaveCount(0);
  await expect.poll(() => savedContent(page)).toBe(EDITED);
});

test('keeps the words typed on a card when a shortcut opens Flow on another topic', async ({ desktopApp, desktopWindow: page }) => {
  await seedTopics(desktopApp, page);
  const board = await openEditedCard(page);
  await page.keyboard.press('ControlOrMeta+1');
  await expect(board).toHaveCount(0);
  await expect.poll(() => activeNodeId(page)).toBe(FLOW_ID);
  await expect.poll(() => savedContent(page)).toBe(EDITED);
  expect((await loadNodeDocument(page, FLOW_ID))?.content).toBe('Flow text');
});
