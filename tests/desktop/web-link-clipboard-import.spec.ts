import fs from 'node:fs/promises';
import path from 'node:path';

import { expect, test } from './harness/fixtures';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

const ARTICLE_URL = 'https://sspai.com/post/60003';
const LOGIN_WALL_URL = 'https://www.zhihu.com/question/19550225';
const ARTIFACTS = path.resolve('.tmp/artifacts/T1021');

interface ClipboardImportOutcome {
  fallbackReason: string | null;
  nodeId: string | null;
}

test('imports a copied public article link, then recognises it again and saves a login-wall link only', async ({
  desktopApp, desktopWindow
}, testInfo) => {
  await fs.mkdir(ARTIFACTS, { recursive: true });
  await expectWorkspaceShell(desktopWindow);
  const importCopiedLink = async (url: string): Promise<ClipboardImportOutcome> => {
    await desktopApp.evaluate(({ clipboard }, text) => { clipboard.clear(); clipboard.writeText(text); }, url);
    return desktopWindow.evaluate(async () => {
      const result = await window.electronAPI!.invoke('run_clipboard_import', {}) as {
        node_id?: string | null; web_link_fallback?: { reason: string };
      } | null;
      return { fallbackReason: result?.web_link_fallback?.reason ?? null, nodeId: result?.node_id ?? null };
    });
  };
  const record = async (name: string, value: unknown) => {
    const file = path.join(ARTIFACTS, `${name}.json`);
    await fs.writeFile(file, JSON.stringify(value, null, 2));
    await testInfo.attach(name, { path: file });
  };

  // 1. A copied public article link imports as a readable Topic.
  const first = await importCopiedLink(ARTICLE_URL);
  expect(first.fallbackReason).toBeNull();
  expect(first.nodeId).toBeTruthy();
  const document = await loadNodeDocument(desktopWindow, first.nodeId!) as { content?: string } | null;
  const content = document?.content ?? '';
  expect(content.length).toBeGreaterThan(200);
  // Images only depend on the source host's hotlink rules (T1019): recorded, never asserted.
  const imageCount = (content.match(/!\[[^\]]*\]\(/g) ?? []).length;
  await desktopWindow.evaluate((id) => window.__folioleWorkspaceDebug!.openNode(id!), first.nodeId);
  await expect(desktopWindow.locator('.prompt-editor-host .cm-content')).not.toBeEmpty();
  const articleShot = path.join(ARTIFACTS, 'article.png');
  await desktopWindow.screenshot({ path: articleShot });
  await testInfo.attach('article', { path: articleShot });
  await record('article', { contentLength: content.length, firstLine: content.split('\n')[0], imageCount,
    nodeId: first.nodeId });

  // 2. The same link again opens the Topic already in the library.
  const second = await importCopiedLink(ARTICLE_URL);
  expect(second.fallbackReason).toBe('existing');
  expect(second.nodeId).toBe(first.nodeId);

  // 3. A login-wall link keeps only the link and says a sign-in is needed.
  const wall = await importCopiedLink(LOGIN_WALL_URL);
  expect(wall.fallbackReason).toBe('blocked');
  expect(wall.nodeId).toBeTruthy();
  const wallDocument = await loadNodeDocument(desktopWindow, wall.nodeId!) as { content?: string } | null;
  expect(wallDocument?.content ?? '').toContain(LOGIN_WALL_URL);
  await record('outcomes', { article: first, existing: second, loginWall: wall });
});
