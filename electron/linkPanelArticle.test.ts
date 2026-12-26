// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fromId: vi.fn(), importPage: vi.fn(), open: vi.fn(), peek: vi.fn(), rules: vi.fn() }));
vi.mock('electron', () => ({ webContents: { fromId: mocks.fromId } }));
vi.mock('./import/webPageRead.js', async (original) => ({
  ...await original<typeof import('./import/webPageRead.js')>(), readSavedWebPageRules: mocks.rules
}));
vi.mock('./import/webLinkLibrary.js', () => ({ openWebLinkLibraryTopic: mocks.open, peekWebLinkLibraryTopic: mocks.peek }));
vi.mock('./import/managedInboxEvents.js', () => ({ notifyManagedInboxUpdated: vi.fn() }));
vi.mock('./clipper/clipperPageImport.js', async (original) => ({
  ...await original<typeof import('./clipper/clipperPageImport.js')>(), importClippedPage: mocks.importPage
}));

const { readLinkPanelArticle, saveLinkPanelPage } = await import('./linkPanelArticle.js');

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

beforeEach(() => {
  mocks.rules.mockReset().mockResolvedValue([]);
  mocks.importPage.mockReset().mockResolvedValue({ node_id: 'new', status: 'saved' });
  mocks.open.mockReset().mockResolvedValue(null);
  mocks.peek.mockReset().mockResolvedValue(null);
});

it('gives the article of the loaded page as Markdown', async () => {
  panel(ARTICLE);
  const result = await readLinkPanelArticle(7, host);
  expect(result).toMatchObject({ kind: 'article' });
  expect(result.kind === 'article' && result.content).toContain('A long enough paragraph');
  expect(result.kind === 'article' && result.content).not.toContain('Menu');
});

it('leaves pages without an article, front pages and videos as they are', async () => {
  panel('<html><body><button>Play</button></body></html>');
  expect(await readLinkPanelArticle(7, host)).toEqual({ inLibrary: false, kind: 'none' });
  for (const url of ['https://a.example/', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'about:blank']) {
    const read = panel(ARTICLE, url);
    expect(await readLinkPanelArticle(7, host)).toEqual({ inLibrary: false, kind: 'page' });
    expect(read).not.toHaveBeenCalled();
  }
});

it('reads only a link panel of the window that asks', async () => {
  for (const overrides of [{ hostWebContents: { id: 2 } }, { getType: () => 'window' }, { isDestroyed: () => true }]) {
    const read = panel(ARTICLE, undefined, overrides);
    expect(await readLinkPanelArticle(7, host)).toEqual({ inLibrary: false, kind: 'none' });
    expect(read).not.toHaveBeenCalled();
  }
  expect(await readLinkPanelArticle('7', host)).toEqual({ inLibrary: false, kind: 'none' });
});

it('leaves the page on screen when it goes away while being read', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  panel(null, undefined, { mainFrame: { executeJavaScript: vi.fn().mockRejectedValue(new Error('gone')) } });
  expect(await readLinkPanelArticle(7, host)).toEqual({ inLibrary: false, kind: 'none' });
  warn.mockRestore();
});

it('tells whether the library holds the page, leaving out the trash', async () => {
  panel(ARTICLE);
  mocks.peek.mockResolvedValue({ deleted: false, nodeId: 'topic' });
  expect(await readLinkPanelArticle(7, host)).toMatchObject({ inLibrary: true, kind: 'article' });
  mocks.peek.mockResolvedValue({ deleted: true, nodeId: 'topic' });
  expect(await readLinkPanelArticle(7, host)).toMatchObject({ inLibrary: false, kind: 'article' });
});

it('saves the page as it is loaded, once', async () => {
  panel(ARTICLE);
  expect(await saveLinkPanelPage(7, host)).toBe('saved');
  expect(mocks.importPage).toHaveBeenCalledWith({ html: ARTICLE, restore: false, saveCopy: true, url: 'https://a.example/post' }, expect.anything());

  mocks.open.mockResolvedValueOnce({ nodeId: 'topic', restored: false }).mockResolvedValueOnce({ nodeId: 'topic', restored: true });
  expect(await saveLinkPanelPage(7, host)).toBe('existing');
  expect(await saveLinkPanelPage(7, host)).toBe('restored');
  expect(mocks.importPage).toHaveBeenCalledOnce();
});

it('says when nothing was saved', async () => {
  panel(ARTICLE);
  mocks.importPage.mockResolvedValueOnce({ node_id: null, status: 'no_article' }).mockResolvedValueOnce({ node_id: null, status: 'unreachable' });
  expect(await saveLinkPanelPage(7, host)).toBe('no_article');
  expect(await saveLinkPanelPage(7, host)).toBe('failed');
  panel(ARTICLE, undefined, { hostWebContents: { id: 2 } });
  expect(await saveLinkPanelPage(7, host)).toBe('failed');
  expect(mocks.importPage).toHaveBeenCalledTimes(2);
});
