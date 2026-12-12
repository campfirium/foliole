import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

// Imported text can keep Windows line endings; the editor counts each as one character.
const CONTENT = '# Facts\r\n\r\nintro line\r\n\r\nsecond line\r\n\r\nthird line\r\n\r\nstatute and statute';

test('marks a new cloze on a CRLF topic where the reader selected it', async ({ desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await page.evaluate(async (content) => {
    const api = window.__folioleWorkspaceDebug!;
    await api.seedNodes([{ id: 'crlf-source', kind: 'topic', title: 'CRLF source', content }], { persist: true });
    await api.openNode('crlf-source');
  }, CONTENT);
  const host = page.locator('.prompt-editor-host');
  const editorText = CONTENT.replaceAll('\r\n', '\n');
  await expect.poll(() => page.evaluate(() => window.__folioleDebug?.getEditorContent?.('prompt-editor'))).toBe(editorText);

  const line = host.locator('.cm-line', { hasText: 'statute and statute' });
  await line.dblclick({ position: { x: 8, y: 8 } });
  await page.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: /^(Cloze|填空)$/ }).click();

  const mark = host.locator('.cm-md-cloze');
  await expect(mark).toHaveText('statute');
  // The stored range counts the parent's own CRLF breaks.
  await expect.poll(() => page.evaluate(async () => {
    const snapshot = await window.electronAPI?.invoke('load_workspace_list_snapshot', { includePdfOpenings: false });
    const nodes = Object.values(snapshot?.nodesById ?? {}) as Array<{
      anchorLink?: { locator?: { from: number } } | null; parentNodeId: string | null;
    }>;
    return nodes.find((node) => node.parentNodeId === 'crlf-source')?.anchorLink?.locator?.from ?? null;
  })).toBe(CONTENT.indexOf('statute'));

  // Reopen from the library so the mark comes from the stored range, not the one just created.
  await page.reload();
  await expectWorkspaceShell(page);
  await page.evaluate(async () => window.__folioleWorkspaceDebug!.openNode('crlf-source'));
  await expect(mark).toHaveText('statute');
  await page.screenshot({ path: '.tmp/artifacts/T993/r1/crlf-cloze.png' });
});
