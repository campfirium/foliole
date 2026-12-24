import { sliceAideMaterialText } from '../../lib/core/assistant/aideMaterialText.js';
import { arxivHtmlUrl, parseArxivLink } from '../../lib/core/import/arxivLink.js';
import { readWebLinkArticle } from '../../lib/core/import/webLinkArticleSource.js';
import { matchWebPageRule, type WebPageRule } from '../../lib/core/import/webPageRule.js';

import { readClippedWebPage } from './clippedWebPages.js';
import { keepLastWebPage } from './keptWebPage.js';
import type { WebPageInspection, WebPagePart, WebPagePartRequest } from './webPageInspect.js';
import {
  fetchWebPage, readSavedWebPageRules, readWebPageArticle, webPageArticlePayload, webPageFailure, type WebPage, type WebPageResponse
} from './webPageRead.js';
import { runWebPageInspectJobOffMainThread } from './webPageWorkerClient.js';
import { readYoutubeArticle } from './youtubeVideoRead.js';

const keptPage = keepLastWebPage<WebPage>();
export const releaseInspectedWebPage = keptPage.release;

/** The page as the user sent it from the browser, unless the agent asks for what the website answers. */
function readSentPage({ pageSource, url }: WebLinkInspectRequest) {
  const sent = pageSource === 'website' ? null : readClippedWebPage(url);
  return {
    page: sent === 'expired' ? null : sent,
    page_source: sent === 'expired' ? 'website_browser_page_expired' as const : sent ? 'browser' as const : 'website' as const
  };
}

async function fetchInspectedPage(url: string): Promise<WebPageResponse> {
  const kept = keptPage.read(url);
  if (kept) return kept;
  const page = await fetchWebPage(globalThis.fetch, url);
  if (page.kind === 'ok') keptPage.keep(url, page);
  return page;
}

export interface WebLinkInspectRequest {
  limit?: number | undefined;
  offset?: number | undefined;
  /** `website` leaves out the page the user sent from the browser. */
  pageSource?: 'website' | undefined;
  /** Returns this part of the page's own HTML instead of the imported article. */
  part?: WebPagePartRequest | undefined;
  /** Tried in place of the saved rules, whatever its scope. */
  testRule?: WebPageRule | undefined;
  url: string;
}

function failure(outcome: { fallback: { reason: string; status?: number } }) {
  return { http_status: outcome.fallback.status ?? null, reason: outcome.fallback.reason, status: 'failed' as const };
}

async function inspectPart(url: string, part: WebPagePartRequest, request: WebLinkInspectRequest) {
  const paper = parseArxivLink(url);
  const { page: sent, page_source } = readSentPage(request);
  const response = sent ?? await fetchInspectedPage(paper ? arxivHtmlUrl(paper) : url);
  const failed = webPageFailure(response);
  if (failed) return { result: failure(failed.outcome) };
  const page = response as WebPage;
  const read = await runWebPageInspectJobOffMainThread({
    input: { bytes: page.bytes, contentType: page.contentType }, part, task: 'read'
  }) as WebPagePart;
  const shared = { final_url: page.finalUrl, match_count: read.matchCount, page_source };
  if (read.kind === 'find') return { ...shared, matches: read.matches };
  return { ...shared, html: sliceAideMaterialText(read.html, request.offset, request.limit) };
}

/** Whether the rule gave the body. An arXiv paper is read its own way, whatever the rules say. */
function describeRule(rule: WebPageRule | null, tested: boolean, inspection: WebPageInspection) {
  if (!rule) return null;
  const applied = inspection.article.kind === 'article' && !inspection.article.ruleMissed;
  return {
    content_selector: rule.content,
    remove_selector: rule.remove ?? null,
    scope: tested ? null : rule.scope,
    source: tested ? 'test' : 'saved',
    status: inspection.paper ? 'not_used' : applied ? 'applied' : inspection.article.kind === 'blocked' ? 'blocked' : 'missed',
    title_selector: rule.title ?? null
  };
}

async function inspectArticle(url: string, request: WebLinkInspectRequest) {
  const seen: { finalUrl: string | null; inspection: WebPageInspection | null; rule: WebPageRule | null } =
    { finalUrl: null, inspection: null, rule: null };
  const { page: sent, page_source } = readSentPage(request);
  const source = await readWebLinkArticle(url, (pageUrl, paperOnly) => readWebPageArticle({
    extract: async (input) => {
      const inspection = await runWebPageInspectJobOffMainThread({ input, task: 'inspect' }) as WebPageInspection;
      Object.assign(seen, { finalUrl: input.url, inspection, rule: input.rule ?? request.testRule ?? null });
      return inspection.article;
    },
    fetchPage: async (address) => sent ?? fetchInspectedPage(address),
    resolveRule: async (finalUrl) => request.testRule ?? matchWebPageRule(await readSavedWebPageRules(), finalUrl)
  }, pageUrl, paperOnly), (videoId) => readYoutubeArticle(globalThis.fetch, videoId));
  const shared = {
    final_url: seen.finalUrl ?? (source.kind === 'article' ? source.article.finalUrl : null),
    page_source,
    rule: seen.inspection ? describeRule(seen.rule, Boolean(request.testRule), seen.inspection) : null,
    selector_matches: seen.inspection?.selectors ?? null
  };
  if (source.kind === 'paper-pdf') return { ...shared, result: { status: 'paper_pdf' as const } };
  if (source.kind === 'failed') {
    // A bot check is often gone on the next try, so it is not kept.
    if (source.outcome.fallback.reason === 'blocked') releaseInspectedWebPage();
    return { ...shared, result: failure(source.outcome) };
  }
  const payload = await webPageArticlePayload(source.article);
  return {
    ...shared,
    result: {
      status: 'article' as const, title: source.article.title, word_count: source.article.wordCount,
      ...sliceAideMaterialText(payload.content, request.offset, request.limit)
    }
  };
}

/**
 * Shows an agent what importing a link would give, with the saved rules or one it wants to try, or part of the
 * page's own HTML. Nothing is written to the library.
 */
export async function inspectWebLink(request: WebLinkInspectRequest) {
  const { part, url } = request;
  try {
    const inspected = part ? await inspectPart(url, part, request) : await inspectArticle(url, request);
    return { untrusted_content: true, url, ...inspected };
  } catch (error) {
    // A page whose text cannot be decoded or parsed; an import of it fails for the same reason.
    const message = error instanceof Error ? error.message : String(error);
    return { result: { http_status: null, message, reason: 'unreadable', status: 'failed' as const }, untrusted_content: true, url };
  }
}
