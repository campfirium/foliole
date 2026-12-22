import { expect, test } from './harness/fixtures';
import { readDocument } from './harness/imageClozeSource';
import { moveSeededFrontmatter } from './harness/nodeFrontmatter';
import { expectWorkspaceShell } from './harness/settings';

const YAML = '---\nauthor: Ada Lovelace\ncategory: memory\n---\n';
const BODY = 'Spacing keeps a highlighted sentence in reach.';

test('a migrated article shows its properties with its highlight, and typed YAML moves there on leave', async ({
  desktopApp, desktopWindow: page
}, testInfo) => {
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => Boolean(window.__folioleWorkspaceDebug));
  const from = YAML.length + BODY.indexOf('highlighted');
  await page.evaluate(async ({ content, from }) => {
    await window.__folioleWorkspaceDebug!.seedNodes!([
      { id: 'legacy-article', kind: 'topic', title: 'Legacy article', content },
      { id: 'legacy-highlight', kind: 'topic', title: 'highlighted', content: 'highlighted', parentNodeId: 'legacy-article',
        anchorLink: { id: 'legacy-anchor', kind: 'highlight', locator: { from, to: from + 11, originalText: 'highlighted' } } },
      { id: 'other-article', kind: 'topic', title: 'Other article', content: 'Another article.' }
    ], { persist: true });
  }, { content: YAML + BODY, from });

  await moveSeededFrontmatter(desktopApp, ['legacy-article']);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => Boolean(window.__folioleWorkspaceDebug));
  await page.evaluate(() => window.__folioleWorkspaceDebug!.openNode('legacy-article'));

  const editor = page.locator('.cm-content').first();
  await expect(page.locator('.cm-md-frontmatter-compact, .cm-md-frontmatter-header').first()).toContainText('Ada Lovelace');
  await expect(editor).not.toContainText('category: memory');
  await expect(page.locator('.cm-md-highlight').first()).toHaveText('highlighted');
  await page.screenshot({ path: testInfo.outputPath('migrated-properties.png') });

  await page.evaluate(() => window.__folioleWorkspaceDebug!.openNode('other-article'));
  await expect(editor).toContainText('Another article.');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+ArrowUp');
  await page.keyboard.insertText('---\nauthor: Grace Hopper\n---\n');
  await page.evaluate(() => window.__folioleWorkspaceDebug!.openNode('legacy-article'));

  await expect.poll(async () => readDocument(page, 'other-article'))
    .toMatchObject({ content: 'Another article.', frontmatter: '---\nauthor: Grace Hopper\n---\n' });
  await page.evaluate(() => window.__folioleWorkspaceDebug!.openNode('other-article'));
  await expect(page.locator('.cm-md-frontmatter-compact, .cm-md-frontmatter-header').first()).toContainText('Grace Hopper');
  await page.screenshot({ path: testInfo.outputPath('moved-properties.png') });
});

test('a Topic imported from the clipboard shows its YAML properties as soon as it opens', async ({
  desktopApp, desktopWindow: page
}, testInfo) => {
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => Boolean(window.__folioleWorkspaceDebug));
  // The clipboard is replaced inside the app, so the machine's own clipboard is left alone.
  await desktopApp.evaluate(async ({ nativeImage }, text) => {
    const pathApi = process.getBuiltinModule('path')!;
    const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const { electronClipboardAccess } = require(pathApi.join(process.cwd(), 'dist/electron/clipboardAccess.js'));
    Object.assign(electronClipboardAccess, {
      availableFormats: () => ['text/plain'],
      readBookmark: () => ({ title: '', url: '' }),
      readBuffer: () => Buffer.alloc(0),
      readHTML: () => '',
      readImage: () => nativeImage.createEmpty(),
      readText: () => text
    });
  }, `${YAML}\n# Clipboard article\n\n${BODY}`);
  const nodeId = await page.evaluate(async () => {
    const result = await window.electronAPI!.invoke('run_clipboard_import', {}) as { node_id: string };
    return result.node_id;
  });
  await page.waitForFunction((id) => {
    window.__folioleWorkspaceDebug!.openNode(id);
    return document.querySelector('.cm-content')?.textContent?.includes('Spacing keeps') === true;
  }, nodeId);

  await expect(page.locator('.cm-md-frontmatter-compact, .cm-md-frontmatter-header').first()).toContainText('Ada Lovelace');
  await page.screenshot({ path: testInfo.outputPath('imported-properties.png') });
});
