import { webContents, type WebContents } from 'electron';

import { matchWebPageRule } from '../lib/core/import/webPageRule.js';
import { parseYoutubeVideoId } from '../lib/core/import/youtubeLink.js';
import type { LinkPanelArticle } from '../lib/platform/nativeWebPageRuleContract.js';
import { REMOTE_WEB_PAGE_MAX_BYTES } from '../lib/platform/remoteImageResourceContract.js';

import { toWebPage } from './clipper/clipperPageImport.js';
import { readSavedWebPageRules, readWebPageArticle, webPageArticlePayload } from './import/webPageRead.js';
import { extractWebPageOffMainThread } from './import/webPageWorkerClient.js';

const NO_ARTICLE: LinkPanelArticle = { kind: 'none' };

/** A video is watched on its page, and a site's front page is a list of links rather than an article. */
function mayHoldArticle(address: string) {
  try {
    const url = new URL(address);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    return !parseYoutubeVideoId(address) && (url.pathname !== '/' || url.search !== '');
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

/**
 * Reads the article out of the page a link panel already loaded, the way an import of its link would,
 * so nothing is downloaded a second time and nothing is saved.
 */
export async function readLinkPanelArticle(id: unknown, sender: WebContents | undefined): Promise<LinkPanelArticle> {
  const contents = findLinkPanel(id, sender);
  const url = contents?.getURL() ?? '';
  if (!contents) return NO_ARTICLE;
  if (!mayHoldArticle(url)) return { kind: 'page' };
  try {
    // The frame's own call answers while the page is still loading; the one on the contents waits until it is done.
    const html: unknown = await contents.mainFrame.executeJavaScript('document.documentElement.outerHTML');
    if (typeof html !== 'string' || html.length > REMOTE_WEB_PAGE_MAX_BYTES) return NO_ARTICLE;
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
