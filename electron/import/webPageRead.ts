import { resolvePresentationMathConverter } from '../../lib/core/import/presentationMathConverter.js';
import { toTextFileImportPayload } from '../../lib/core/import/textFilePayload.js';
import type { WebLinkPageRead } from '../../lib/core/import/webLinkArticleSource.js';
import type { WebPageArticleResult } from '../../lib/core/import/webPageArticle.js';
import type { WebPageRule } from '../../lib/core/import/webPageRule.js';
import type { NativeWebLinkFallback } from '../../lib/platform/nativeContract.js';
import { REMOTE_WEB_PAGE_MAX_BYTES } from '../../lib/platform/remoteImageResourceContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { listWebPageRules } from '../database/webPageRuleSettings.js';
import { FeedHttpError, FeedTooLargeError, requestFeed, type FeedFetch, type FeedHttpRequest } from '../feed/feedHttp.js';

import type { WebPageExtractInput } from './webPageExtract.js';

const PAGE_ACCEPT = 'text/html, application/xhtml+xml;q=0.9, */*;q=0.1';
const PAGE_TIMEOUT_MS = 60_000;

export interface WebLinkFallbackOutcome { fallback: NativeWebLinkFallback; kind: 'fallback' }

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
}

function isHtmlContentType(contentType: string | null) {
  if (!contentType) return true;
  return /^(text\/html|application\/xhtml\+xml)\b/i.test(contentType.trim());
}

export async function fetchWebPage(fetch: FeedFetch, url: string, limits: Pick<FeedHttpRequest, 'accept' | 'maxBytes' | 'saveTo' | 'timeoutMs'> = {}) {
  try {
    return await requestFeed(fetch, {
      accept: PAGE_ACCEPT, allowPrivateNetwork: false, maxBytes: REMOTE_WEB_PAGE_MAX_BYTES, timeoutMs: PAGE_TIMEOUT_MS, ...limits, url
    }, Date.now());
  } catch (error) {
    const message = error instanceof FeedHttpError || error instanceof Error ? error.message : String(error);
    return error instanceof FeedTooLargeError
      ? { declaredBytes: error.declaredBytes, kind: 'too-large' as const, message }
      : { kind: 'network-error' as const, message };
  }
}

export function webLinkFallback(reason: NativeWebLinkFallback['reason'], status?: number): WebLinkFallbackOutcome {
  return { fallback: status === undefined ? { reason } : { reason, status }, kind: 'fallback' };
}

export type WebPageResponse = Awaited<ReturnType<typeof fetchWebPage>>;
export type WebPage = Extract<WebPageResponse, { kind: 'ok' }>;
type PageFailure = Exclude<WebLinkPageRead<never, WebLinkFallbackOutcome>, { kind: 'article' }>;

/** Why a response is no web page to read an article from; null when it is one. */
export function webPageFailure(response: WebPageResponse): PageFailure | null {
  if (response.kind === 'network-error') return { kind: 'failed', outcome: webLinkFallback('unreachable') };
  if (response.kind === 'too-large') return { kind: 'too-large', outcome: webLinkFallback('no_article') };
  if (response.kind === 'not-modified') return { kind: 'missing', outcome: webLinkFallback('no_article') };
  if (response.kind === 'http-error') {
    const outcome = webLinkFallback(response.status === 401 || response.status === 403 ? 'blocked' : 'unreachable', response.status);
    return { kind: response.status === 404 ? 'missing' : 'failed', outcome };
  }
  if (!isHtmlContentType(response.contentType)) return { kind: 'failed', outcome: webLinkFallback('not_web_page') };
  return null;
}

export function readSavedWebPageRules() {
  return runWithDatabaseConnectionOwner(listWebPageRules);
}

/** The article with the address its page finally answered from, after redirects. */
export type WebPageArticle = Extract<WebPageArticleResult, { kind: 'article' }> & {
  finalUrl: string;
  /** A YouTube video that came without its transcript. */
  transcriptMissing?: true;
};

/** Reads one page's article. An import and an agent's inspection both go through here, so they give the same result. */
export async function readWebPageArticle(
  deps: {
    extract: (input: WebPageExtractInput) => Promise<WebPageArticleResult>;
    fetchPage: (url: string) => Promise<WebPageResponse>;
    resolveRule: (finalUrl: string) => Promise<WebPageRule | null>;
  },
  pageUrl: string,
  paperOnly: boolean
): Promise<WebLinkPageRead<WebPageArticle, WebLinkFallbackOutcome>> {
  const response = await deps.fetchPage(pageUrl);
  const failure = webPageFailure(response);
  if (failure) return failure;
  const { bytes, contentType, finalUrl } = response as WebPage;
  const article = await deps.extract({
    bytes, contentType, paperOnly, rule: paperOnly ? null : await deps.resolveRule(finalUrl), url: finalUrl
  });
  if (article.kind === 'blocked') return { kind: 'failed', outcome: webLinkFallback('blocked') };
  if (article.kind === 'no-article') return { kind: 'missing', outcome: webLinkFallback('no_article') };
  return { kind: 'article', article: { ...article, finalUrl } };
}

/** The Markdown an article is imported as, before its images are downloaded. */
export async function webPageArticlePayload(article: WebPageArticle) {
  const html = article.titleInHtml ? article.html : `<h1>${escapeHtml(article.title)}</h1>\n${article.html}`;
  return toTextFileImportPayload(html, 'html', await resolvePresentationMathConverter(html));
}
