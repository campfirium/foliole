import { webContents, type WebContents } from 'electron';

import { matchWebPageRule } from '../lib/core/import/webPageRule.js';
import { parseYoutubeVideoId } from '../lib/core/import/youtubeLink.js';
import type { LinkPanelArticle, LinkPanelSaveStatus } from '../lib/platform/nativeWebPageRuleContract.js';
import { REMOTE_WEB_PAGE_MAX_BYTES } from '../lib/platform/remoteImageResourceContract.js';

import { importClippedPage, toWebPage } from './clipper/clipperPageImport.js';
import { notifyManagedInboxUpdated } from './import/managedInboxEvents.js';
import { openWebLinkLibraryTopic, peekWebLinkLibraryTopic } from './import/webLinkLibrary.js';
import { readSavedWebPageRules, readWebPageArticle, webPageArticlePayload } from './import/webPageRead.js';
import { extractWebPageOffMainThread } from './import/webPageWorkerClient.js';

type ArticleRead = { content: string; kind: 'article' } | { kind: 'none' | 'page' };

const NO_ARTICLE = { kind: 'none' } as const;

function isWebAddress(address: string) {
  return /^https?:/i.test(address);
}

/** A video is watched on its page, and a site's front page is a list of links rather than an article. */
function mayHoldArticle(address: string) {
  try {
    const url = new URL(address);
    return isWebAddress(address) && !parseYoutubeVideoId(address) && (url.pathname !== '/' || url.search !== '');
  } catch {
    return false;
  }
}

/** Only the window showing a link panel may read it. */
function findLinkPanel(id: unknown, sender: WebContents | undefined) {
  if (typeof id !== 'number' || !Number.isInteger(id) || !sender) return null;
  const contents = webContents.fromId(id);
  if (!contents || contents.isDestroyed() || contents.getType() !== 'webview') return null;
  return contents.hostWebContents === sender ? contents : null;
}

/** The frame's own call answers while the page is still loading; the one on the contents waits until it is done. */
async function readPageHtml(contents: WebContents) {
  const html: unknown = await contents.mainFrame.executeJavaScript('document.documentElement.outerHTML');
  return typeof html === 'string' && html.length <= REMOTE_WEB_PAGE_MAX_BYTES ? html : null;
}

async function readArticle(contents: WebContents, url: string): Promise<ArticleRead> {
  if (!mayHoldArticle(url)) return { kind: 'page' };
  try {
    const html = await readPageHtml(contents);
    if (html === null) return NO_ARTICLE;
    const read = await readWebPageArticle({
      extract: extractWebPageOffMainThread,
      fetchPage: async () => toWebPage({ html, url }),
      resolveRule: async (address) => matchWebPageRule(await readSavedWebPageRules(), address)
    }, url, false);
    if (read.kind !== 'article') return NO_ARTICLE;
    return { content: (await webPageArticlePayload(read.article)).content, kind: 'article' };
  } catch (error) {
    // The page left or could not be parsed; the panel keeps showing it.
    console.warn('[link-panel] article could not be read', error);
    return NO_ARTICLE;
  }
}

async function isInLibrary(url: string) {
  if (!isWebAddress(url)) return false;
  try {
    const match = await peekWebLinkLibraryTopic(url);
    return match !== null && !match.deleted;
  } catch (error) {
    console.warn('[link-panel] library could not be checked', error);
    return false;
  }
}

/**
 * Reads the article out of the page a link panel already loaded, the way an import of its link would,
 * so nothing is downloaded a second time and nothing is saved.
 */
export async function readLinkPanelArticle(id: unknown, sender: WebContents | undefined): Promise<LinkPanelArticle> {
  const contents = findLinkPanel(id, sender);
  if (!contents) return { ...NO_ARTICLE, inLibrary: false };
  const url = contents.getURL();
  const [article, inLibrary] = await Promise.all([readArticle(contents, url), isInLibrary(url)]);
  return { ...article, inLibrary };
}

/** Saves the page a link panel shows to the Inbox. A page the library holds is left as it is, one in the trash comes back. */
export async function saveLinkPanelPage(id: unknown, sender: WebContents | undefined): Promise<LinkPanelSaveStatus> {
  const contents = findLinkPanel(id, sender);
  const url = contents?.getURL() ?? '';
  if (!contents || !isWebAddress(url)) return 'failed';
  try {
    const html = await readPageHtml(contents);
    const existing = await openWebLinkLibraryTopic(url);
    if (existing) return existing.restored ? 'restored' : 'existing';
    if (html === null) return 'failed';
    const outcome = await importClippedPage({ html, restore: false, saveCopy: true, url }, { notifyImported: notifyManagedInboxUpdated });
    if (outcome.node_id) return 'saved';
    return outcome.status === 'no_article' ? 'no_article' : 'failed';
  } catch (error) {
    console.warn('[link-panel] page could not be saved', error);
    return 'failed';
  }
}
