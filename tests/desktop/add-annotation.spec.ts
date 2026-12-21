import { expect, test } from './harness/fixtures';
import { IMMERSIVE_READING_KEY } from './harness/immersiveReadingShortcut';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

const TOPIC_ID = 'playwright-add-annotation';
const OLDER_TOPIC_ID = 'playwright-add-annotation-older';

test('saving an annotation from a text selection persists the excerpt', async ({ desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await desktopWindow.evaluate(async (topicId) => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([{
      content: 'Alpha Beta Gamma',
      id: topicId,
      kind: 'topic',
      title: 'Annotation source'
    }]);
    await window.__folioleWorkspaceDebug?.openNode?.(topicId);
  }, TOPIC_ID);
  await expect.poll(() => desktopWindow.evaluate(() =>
    window.__folioleDebug?.setEditorSelection?.('prompt-editor', 6, 10) ?? false
  )).toBe(true);

  await desktopWindow.locator('.prompt-editor-host .cm-content').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(new MouseEvent('mouseup', {
      bubbles: true,
      button: 0,
      clientX: rect.left + 120,
      clientY: rect.top + 20
    }));
  });
  const toolbar = desktopWindow.locator('[data-annotation-toolbar="true"]');
  await toolbar.getByRole('button', { name: 'Add Annotation' }).click();
  await desktopWindow.getByPlaceholder(/Add an annotation|添加批注/).fill('Reader thought');
  await desktopWindow.getByRole('button', { name: /^(Save|保存)$/ }).click();

  await expect.poll(() => desktopWindow.evaluate((topicId) =>
    window.__folioleWorkspaceDebug?.listNodes?.()
      .map(({ id }) => window.__folioleWorkspaceDebug?.getNode?.(id))
      .find((node) => node?.parentNodeId === topicId && node?.content === 'Beta\n※ Reader thought')?.id ?? null,
    TOPIC_ID
  )).not.toBeNull();
  const createdId = await desktopWindow.evaluate((topicId) => window.__folioleWorkspaceDebug?.listNodes?.()
    .map(({ id }) => window.__folioleWorkspaceDebug?.getNode?.(id))
    .find((node) => node?.parentNodeId === topicId && node?.content === 'Beta\n※ Reader thought')?.id ?? null,
  TOPIC_ID);
  expect(createdId).toBeTruthy();
  await expect.poll(async () => (await loadNodeDocument(desktopWindow, createdId!))?.content)
    .toBe('Beta\n※ Reader thought');
  await desktopWindow.screenshot({ path: '.tmp/artifacts/desktop-acceptance/add-annotation-saved.png' });
});

test('adding an annotation to an existing highlight persists the updated excerpt', async ({ desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await desktopWindow.evaluate(async (topicId) => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([{
      content: 'Alpha Beta Gamma', id: topicId, kind: 'topic', title: 'Annotation source'
    }]);
    await window.__folioleWorkspaceDebug?.openNode?.(topicId);
  }, TOPIC_ID);
  await expect.poll(() => desktopWindow.evaluate(() =>
    window.__folioleDebug?.setEditorSelection?.('prompt-editor', 6, 10) ?? false
  )).toBe(true);
  await desktopWindow.locator('.prompt-editor-host .cm-content').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(new MouseEvent('mouseup', {
      bubbles: true, button: 0, clientX: rect.left + 120, clientY: rect.top + 20
    }));
  });
  await desktopWindow.locator('[data-annotation-toolbar="true"]')
    .getByRole('button', { name: 'Highlight' }).click();
  await expect.poll(() => desktopWindow.evaluate((topicId) =>
    window.__folioleWorkspaceDebug?.listNodes?.()
      .map(({ id }) => window.__folioleWorkspaceDebug?.getNode?.(id))
      .find((node) => node?.parentNodeId === topicId && node?.content === 'Beta')?.id ?? null,
    TOPIC_ID
  )).not.toBeNull();
  await desktopWindow.locator('.cm-md-highlight').first().click();
  await desktopWindow.locator('[data-annotation-toolbar="true"]')
    .getByRole('button', { name: /^(Add Annotation|添加批注)$/ }).click();
  await desktopWindow.getByPlaceholder(/Add an annotation|添加批注/).fill('Added later');
  await desktopWindow.getByRole('button', { name: /^(Save|保存)$/ }).click();

  const createdId = await desktopWindow.evaluate((topicId) => window.__folioleWorkspaceDebug?.listNodes?.()
    .map(({ id }) => window.__folioleWorkspaceDebug?.getNode?.(id))
    .find((node) => node?.parentNodeId === topicId && Boolean(node.anchorLink))?.id ?? null,
  TOPIC_ID);
  expect(createdId).toBeTruthy();
  await expect.poll(async () => (await loadNodeDocument(desktopWindow, createdId!))?.content)
    .toBe('Beta\n※ Added later');
});

test('the reading mode comment key opens the comment editor and reuses the highlight', async ({ desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await desktopWindow.evaluate(async (topicId) => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([{
      content: 'Alpha Beta Gamma', id: topicId, kind: 'topic', title: 'Annotation source'
    }]);
    await window.__folioleWorkspaceDebug?.openNode?.(topicId);
  }, TOPIC_ID);
  const listExcerpts = () => desktopWindow.evaluate((topicId) => window.__folioleWorkspaceDebug?.listNodes?.()
    .map(({ id }) => window.__folioleWorkspaceDebug?.getNode?.(id))
    .filter((node) => node?.parentNodeId === topicId)
    .map((node) => node?.content), TOPIC_ID);
  await desktopWindow.keyboard.press(IMMERSIVE_READING_KEY);
  await expect(desktopWindow.getByLabel('Window controls')).toHaveCount(0);

  await desktopWindow.keyboard.press('n');
  const comment = desktopWindow.getByPlaceholder(/Add an annotation|添加批注/);
  await expect(comment).toBeFocused();
  await expect(comment).toHaveValue('');
  expect(await listExcerpts()).toEqual([]);
  const lineBox = (await desktopWindow.locator('.prompt-editor-host .cm-paragraph-marker-line').boundingBox())!;
  const commentBox = (await desktopWindow.getByRole('dialog').boundingBox())!;
  expect(commentBox.y - (lineBox.y + lineBox.height)).toBeLessThan(40);
  await desktopWindow.screenshot({ path: '.tmp/artifacts/desktop-acceptance/reading-mode-comment.png' });
  await comment.fill('Reading thought');
  await desktopWindow.getByRole('button', { name: /^(Save|保存)$/ }).click();
  await expect.poll(listExcerpts).toEqual(['Alpha Beta Gamma\n※ Reading thought']);

  await desktopWindow.keyboard.press('n');
  await expect(comment).toHaveValue('Reading thought');
  await comment.press('Escape');
  await expect(comment).toHaveCount(0);
  await expect(desktopWindow.getByLabel('Window controls')).toHaveCount(0);
  expect(await listExcerpts()).toHaveLength(1);
});

test('adding an annotation to an older highlight whose body was trimmed still saves', async ({ desktopWindow: win }) => {
  await expectWorkspaceShell(win);
  await win.evaluate(async (id) => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([{ content: 'Alpha Beta Gamma Delta', id, kind: 'topic', title: 'src' }]);
    await window.__folioleWorkspaceDebug?.openNode?.(id);
  }, OLDER_TOPIC_ID);
  for (const [f, t] of [[0, 5], [6, 10], [11, 16]]) {
    await expect.poll(() => win.evaluate(([a, b]: number[]) => window.__folioleDebug?.setEditorSelection?.('prompt-editor', a!, b!) ?? false, [f, t])).toBe(true);
    await win.locator('.prompt-editor-host .cm-content').evaluate((el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: r.left + 120, clientY: r.top + 20 }));
    });
    await win.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: 'Highlight' }).click();
    await win.waitForTimeout(600);
  }
  await win.locator('.cm-md-highlight').first().click();
  await win.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: /^(Add Annotation|添加批注)$/ }).click();
  await win.getByPlaceholder(/Add an annotation|添加批注/).fill('later');
  await win.getByRole('button', { name: /^(Save|保存)$/ }).click();
  await win.waitForTimeout(1500);
  const failed = await win.getByText(/未能保存|Could not save annotation/).count();
  expect(failed).toBe(0);
});

test('dragging a new selection that ends on an existing highlight annotates the new selection', async ({ desktopWindow: win }) => {
  const id = 'playwright-add-annotation-drag';
  await expectWorkspaceShell(win);
  await win.evaluate(async (topicId) => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([{ content: 'Alpha Beta Gamma Delta', id: topicId, kind: 'topic', title: 'src' }]);
    await window.__folioleWorkspaceDebug?.openNode?.(topicId);
  }, id);
  await expect.poll(() => win.evaluate(() => window.__folioleDebug?.setEditorSelection?.('prompt-editor', 6, 10) ?? false)).toBe(true);
  await win.locator('.prompt-editor-host .cm-content').evaluate((el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: r.left + 120, clientY: r.top + 20 }));
  });
  await win.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: 'Highlight' }).click();
  await expect(win.locator('.cm-md-highlight').first()).toBeVisible();
  // Drag from "ha" (3) into the highlight "Beta" and release on it.
  await expect.poll(() => win.evaluate(() => window.__folioleDebug?.setEditorSelection?.('prompt-editor', 3, 8) ?? false)).toBe(true);
  await win.locator('.cm-md-highlight').first().evaluate((el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  });
  const toolbar = win.locator('[data-annotation-toolbar="true"]');
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole('button', { name: /^(Add Annotation|添加批注)$/ }).click();
  await win.getByPlaceholder(/Add an annotation|添加批注/).fill('new note');
  await win.getByRole('button', { name: /^(Save|保存)$/ }).click();
  await win.waitForTimeout(1500);
  const children = await win.evaluate((topicId) => window.__folioleWorkspaceDebug?.listNodes?.()
    .map(({ id: nid }) => window.__folioleWorkspaceDebug?.getNode?.(nid))
    .filter((node) => node?.parentNodeId === topicId && Boolean(node.anchorLink))
    .map((node) => ({ content: node!.content, text: (node!.anchorLink as { locator?: { originalText?: string } } | undefined)?.locator?.originalText })), id);
  expect(children).toHaveLength(2);
});
