import { readWebLinkArticle } from '../../lib/core/import/webLinkArticleSource.js';
import type { WebPageArticleResult } from '../../lib/core/import/webPageArticle.js';
import { matchWebPageRule, type WebPageRule } from '../../lib/core/import/webPageRule.js';
import { normalizeRemoteImageSourceOrigin } from '../attachments/remoteImageLearnedSources.js';
import type { FeedFetch } from '../feed/feedHttp.js';

import { ImageLocalizationContext, type linkLocalizedImagesToNode } from './imageLocalizationContext.js';
import type { WebPageExtractInput } from './webPageExtract.js';
import { fetchWebPage, readSavedWebPageRules, readWebPageArticle, webPageArticlePayload, type WebPageArticle, type WebPageResponse } from './webPageRead.js';
import { extractWebPageOffMainThread } from './webPageWorkerClient.js';
import { readYoutubeArticle } from './youtubeVideoRead.js';

const IMAGE_LOCALIZATION_BUDGET_MS = 30_000;

export interface WebLinkContentDeps {
  extract?: (input: WebPageExtractInput) => Promise<WebPageArticleResult>;
  fetch?: FeedFetch;
  /** Gives the page the link names in place of fetching it, such as one the user has open in a browser. */
  fetchPage?: (url: string) => Promise<WebPageResponse>;
  /** The title a browser shows for the page, which keeps a video whose site does not answer. */
  knownTitle?: string;
  listRules?: () => Promise<WebPageRule[]>;
  localizeImages?: (markdown: string, sourceOrigin: string | null) => Promise<{
    imageSources: Record<string, string>;
    resourceReferences: Parameters<typeof linkLocalizedImagesToNode>[1];
    text: string;
  }>;
  /** Leaves out what a video says about itself around its transcript. */
  transcriptOnly?: boolean;
}

/** Finds the article behind a link. An import and an update of an earlier import both read it here. */
export function readWebLinkSource(url: string, deps: WebLinkContentDeps) {
  const fetch = deps.fetch ?? globalThis.fetch;
  const resolveRule = async (finalUrl: string) => matchWebPageRule(await (deps.listRules ?? readSavedWebPageRules)(), finalUrl);
  // A page whose text cannot be decoded or parsed has no article, so its link is kept.
  const extract = async (input: WebPageExtractInput): Promise<WebPageArticleResult> => {
    try {
      return await (deps.extract ?? extractWebPageOffMainThread)(input);
    } catch (error) {
      console.warn('[web-link-import] page could not be read', error);
      return { kind: 'no-article' };
    }
  };
  return readWebLinkArticle(url, (pageUrl, paperOnly) =>
    readWebPageArticle({ extract, fetchPage: deps.fetchPage ?? ((address) => fetchWebPage(fetch, address)), resolveRule }, pageUrl, paperOnly),
  (videoId) => readYoutubeArticle(fetch, videoId, deps));
}

/** The Markdown of an article, with its images stored as attachments. */
export async function localizeWebLinkArticle(article: WebPageArticle, deps: Pick<WebLinkContentDeps, 'localizeImages'>) {
  const payload = await webPageArticlePayload(article);
  const localize = deps.localizeImages
    ?? ((markdown: string, sourceOrigin: string | null) => new ImageLocalizationContext({ deadlineAt: Date.now() + IMAGE_LOCALIZATION_BUDGET_MS, sourceOrigin }).localizeMarkdown(markdown));
  const localized = await localize(payload.content, normalizeRemoteImageSourceOrigin(article.finalUrl));
  return { degradedReason: payload.degradedReason, localized };
}
