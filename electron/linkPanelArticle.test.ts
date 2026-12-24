// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fromId: vi.fn(), rules: vi.fn() }));
vi.mock('electron', () => ({ webContents: { fromId: mocks.fromId } }));
vi.mock('./import/webPageRead.js', async (original) => ({
  ...await original<typeof import('./import/webPageRead.js')>(), readSavedWebPageRules: mocks.rules
}));

const { readLinkPanelArticle } = await import('./linkPanelArticle.js');

const host = { id: 1 } as never;
const TEXT = 'A long enough paragraph about reading web pages beside your own notes without losing your place. '.repeat(8);
const ARTICLE = `<html><head><title>Reading beside notes</title></head><body><nav>Menu</nav><article><h1>Reading beside notes</h1><p>${TEXT}</p><p>${TEXT}</p></article></body></html>`;

function panel(html: unknown, url = 'https://a.example/post', overrides: Record<string, unknown> = {}) {
  const executeJavaScript = vi.fn().mockResolvedValue(html);
  mocks.fromId.mockReturnValue({
    getType: () => 'webview', getURL: () => url, hostWebContents: host, isDestroyed: () => false, mainFrame: { executeJavaScript }, ...overrides
  });
  return executeJavaScript;
}

beforeEach(() => mocks.rules.mockReset().mockResolvedValue([]));

it('gives the article of the loaded page as Markdown', async () => {
  panel(ARTICLE);
  const result = await readLinkPanelArticle(7, host);
  expect(result).toMatchObject({ kind: 'article' });
  expect(result.kind === 'article' && result.content).toContain('A long enough paragraph');
  expect(result.kind === 'article' && result.content).not.toContain('Menu');
});

it('leaves pages without an article, front pages and videos as they are', async () => {
  panel('<html><body><button>Play</button></body></html>');
  expect(await readLinkPanelArticle(7, host)).toEqual({ kind: 'none' });
  for (const url of ['https://a.example/', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'about:blank']) {
    const read = panel(ARTICLE, url);
    expect(await readLinkPanelArticle(7, host)).toEqual({ kind: 'page' });
    expect(read).not.toHaveBeenCalled();
  }
});

it('reads only a link panel of the window that asks', async () => {
  for (const overrides of [{ hostWebContents: { id: 2 } }, { getType: () => 'window' }, { isDestroyed: () => true }]) {
    const read = panel(ARTICLE, undefined, overrides);
    expect(await readLinkPanelArticle(7, host)).toEqual({ kind: 'none' });
    expect(read).not.toHaveBeenCalled();
  }
  expect(await readLinkPanelArticle('7', host)).toEqual({ kind: 'none' });
});

it('leaves the page on screen when it goes away while being read', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  panel(null, undefined, { mainFrame: { executeJavaScript: vi.fn().mockRejectedValue(new Error('gone')) } });
  expect(await readLinkPanelArticle(7, host)).toEqual({ kind: 'none' });
  warn.mockRestore();
});
