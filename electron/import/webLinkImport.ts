import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { ar5ivHtmlUrl, arxivAbsUrl, arxivHtmlUrl, arxivPdfUrl, parseArxivLink, readArxivCitationTitle, type ArxivPaper } from '../../lib/core/import/arxivLink.js';
import { buildPdfReaderPlaceholder } from '../../lib/core/import/pdfReaderPlaceholder.js';
import { resolvePresentationMathConverter } from '../../lib/core/import/presentationMathConverter.js';
import { toTextFileImportPayload } from '../../lib/core/import/textFilePayload.js';
import { canonicalWebLinkSource } from '../../lib/core/import/webLinkLibraryMatch.js';
import type { WebPageArticleResult } from '../../lib/core/import/webPageArticle.js';
import type { NativeTextImportArgs, NativeTextImportResult, NativeWebLinkFallback } from '../../lib/platform/nativeContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { runPreparedImport } from '../database/importPipeline.js';
import { registerNodeImageSources } from '../database/nodeImageSources.js';
import { FeedHttpError, FeedTooLargeError, requestFeed, type FeedFetch, type FeedHttpRequest } from '../feed/feedHttp.js';
import { buildPreparedImportRecord } from '../ipc/importPreparedRecord.js';
import { importTargetParentNodeProps, resolveImportHighlightPolicy, resolveImportNodeTitleStrategy } from '../ipc/importSourcePipeline.js';
import { toNativeTextImportResult } from '../ipc/importTextFile.js';

import { ImageLocalizationContext, linkLocalizedImagesToNode } from './imageLocalizationContext.js';
import { withTextImportNodeMutationPatch } from './importNodeMutationPatch.js';
import { openWebLinkLibraryTopic, type WebLinkExistingTopic } from './webLinkLibrary.js';
import type { WebPageExtractInput } from './webPageExtract.js';
import { extractWebPageOffMainThread } from './webPageWorkerClient.js';

const PAGE_ACCEPT = 'text/html, application/xhtml+xml;q=0.9, */*;q=0.1';
const IMAGE_LOCALIZATION_BUDGET_MS = 30_000;
const PAPER_PDF_MAX_BYTES = 50 * 1024 * 1024;
const PAPER_PDF_TIMEOUT_MS = 60_000;

export interface WebLinkImportDeps {
  extract?: (input: WebPageExtractInput) => Promise<WebPageArticleResult>;
  fetch?: FeedFetch;
  findExisting?: (url: string) => Promise<WebLinkExistingTopic | null>;
  localizeImages?: (markdown: string) => Promise<{
    imageSources: Record<string, string>;
    resourceReferences: Parameters<typeof linkLocalizedImagesToNode>[1];
    text: string;
  }>;
}

export type WebLinkImportOutcome =
  | { kind: 'imported'; result: NativeTextImportResult }
  | { fallback: NativeWebLinkFallback; kind: 'fallback' };

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
}

function isHtmlContentType(contentType: string | null) {
  if (!contentType) return true;
  return /^(text\/html|application\/xhtml\+xml)\b/i.test(contentType.trim());
}

async function fetchPage(fetch: FeedFetch, url: string, limits: Pick<FeedHttpRequest, 'accept' | 'maxBytes' | 'timeoutMs'> = {}) {
  try {
    return await requestFeed(fetch, { accept: PAGE_ACCEPT, allowPrivateNetwork: false, ...limits, url }, Date.now());
  } catch (error) {
    const message = error instanceof FeedHttpError || error instanceof Error ? error.message : String(error);
    return error instanceof FeedTooLargeError ? { kind: 'too-large' as const, message } : { kind: 'network-error' as const, message };
  }
}

function fallback(reason: NativeWebLinkFallback['reason'], status?: number): WebLinkImportOutcome {
  return { fallback: status === undefined ? { reason } : { reason, status }, kind: 'fallback' };
}

/** The paper's title from its abstract page, which every arXiv paper has. */
async function readArxivTitle(fetch: FeedFetch, paper: ArxivPaper) {
  const response = await fetchPage(fetch, arxivAbsUrl(paper));
  if (response.kind !== 'ok') return null;
  return readArxivCitationTitle(new TextDecoder().decode(response.bytes.subarray(0, 64 * 1024)));
}

function importOptions(args: NativeTextImportArgs | undefined, url: string) {
  return {
    highlightPolicy: resolveImportHighlightPolicy(args),
    importedAt: new Date().toISOString(),
    // The same page copied again, from any arXiv form or with other tracking parameters, finds this Topic.
    sourceLocator: canonicalWebLinkSource(url),
    sourceTrackingMode: 'untracked' as const,
    ...importTargetParentNodeProps(args),
    titleStrategy: args?.title_strategy ? resolveImportNodeTitleStrategy(args) : 'heading' as const
  };
}

/**
 * A paper with no web version yet arrives as its PDF, read in the PDF reader like an imported PDF file. The
 * download is kept on disk only until the attachment holds a copy.
 */
async function importArxivPdf(paper: ArxivPaper, url: string, args: NativeTextImportArgs | undefined, fetch: FeedFetch):
  Promise<WebLinkImportOutcome> {
  const response = await fetchPage(fetch, arxivPdfUrl(paper), {
    accept: 'application/pdf', maxBytes: PAPER_PDF_MAX_BYTES, timeoutMs: PAPER_PDF_TIMEOUT_MS
  });
  if (response.kind === 'too-large') return fallback('too_large');
  if (response.kind === 'network-error' || response.kind === 'not-modified') return fallback('unreachable');
  if (response.kind === 'http-error') return fallback('unreachable', response.status);
  if (new TextDecoder().decode(response.bytes.subarray(0, 5)) !== '%PDF-') return fallback('no_article');
  const title = await readArxivTitle(fetch, paper) ?? `arXiv ${paper.id}`;
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-paper-'));
  try {
    const pdfSourcePath = path.join(directory, `${paper.id.replace('/', '_')}${paper.version ?? ''}.pdf`);
    await fs.writeFile(pdfSourcePath, response.bytes);
    const prepared = buildPreparedImportRecord(
      { filePath: url, kind: 'pdf', sourceName: title },
      { content: buildPdfReaderPlaceholder(`${title}.pdf`), degradedReason: null, ...importOptions(args, url) }
    );
    const result = await runWithDatabaseConnectionOwner(() =>
      withTextImportNodeMutationPatch(toNativeTextImportResult(runPreparedImport({ ...prepared, pdfSourcePath }))));
    return { kind: 'imported', result: { ...result, web_link_fallback: { reason: 'paper_pdf' } } };
  } finally {
    await fs.rm(directory, { force: true, recursive: true });
  }
}

type ArticleRead =
  | { article: Extract<WebPageArticleResult, { kind: 'article' }> }
  /** The page is not there, or holds no article. */
  | { missing: true; outcome: WebLinkImportOutcome }
  | { outcome: WebLinkImportOutcome };

async function readArticle(fetch: FeedFetch, extract: NonNullable<WebLinkImportDeps['extract']>, pageUrl: string,
  paperOnly: boolean): Promise<ArticleRead> {
  const response = await fetchPage(fetch, pageUrl);
  if (response.kind === 'network-error') return { outcome: fallback('unreachable') };
  if (response.kind === 'too-large' || response.kind === 'not-modified') return { missing: true, outcome: fallback('no_article') };
  if (response.kind === 'http-error') {
    const outcome = fallback(response.status === 401 || response.status === 403 ? 'blocked' : 'unreachable', response.status);
    return response.status === 404 ? { missing: true, outcome } : { outcome };
  }
  if (!isHtmlContentType(response.contentType)) return { outcome: fallback('not_web_page') };
  const article = await extract({ bytes: response.bytes, contentType: response.contentType, paperOnly, url: response.finalUrl });
  if (article.kind === 'blocked') return { outcome: fallback('blocked') };
  if (article.kind === 'no-article') return { missing: true, outcome: fallback('no_article') };
  return { article };
}

/** Answers with the Topic already holding the page; nothing is imported, so no import is recorded. */
function existingTopicResult(url: string, existing: WebLinkExistingTopic): NativeTextImportResult {
  const source = canonicalWebLinkSource(url);
  return {
    content_fingerprint: '',
    degraded_reason: null,
    duplicate_semantic: 'duplicate',
    failure_reason: null,
    import_id: `web-link-existing:${existing.nodeId}:${Date.now()}`,
    imported_at: new Date().toISOString(),
    node_id: existing.nodeId,
    provider: 'desktop_text_file',
    result_status: 'imported',
    source_fingerprint: '',
    source_kind: 'html',
    source_locator: source,
    source_name: source,
    web_link_fallback: { reason: existing.restored ? 'restored' : 'existing' }
  };
}

/**
 * Fetches one public page, keeps its article and imports it the way a saved HTML page is imported, with
 * the images stored as attachments. Anything short of an article answers why, so the caller can keep the
 * link as a plain note instead.
 */
export async function runWebLinkImport(url: string, args: NativeTextImportArgs | undefined, deps: WebLinkImportDeps = {}):
  Promise<WebLinkImportOutcome> {
  // An arXiv abstract or PDF link opens the paper's web version, whose formulas carry TeX.
  const existing = await (deps.findExisting ?? openWebLinkLibraryTopic)(url);
  if (existing) return { kind: 'imported', result: existingTopicResult(url, existing) };
  const fetch = deps.fetch ?? globalThis.fetch;
  const extract = deps.extract ?? extractWebPageOffMainThread;
  const arxiv = parseArxivLink(url);
  let read = await readArticle(fetch, extract, arxiv ? arxivHtmlUrl(arxiv) : url, Boolean(arxiv));
  if (arxiv && 'missing' in read) {
    // arXiv has no web version: ar5iv often converted the paper anyway, and only then does the PDF come in.
    read = await readArticle(fetch, extract, ar5ivHtmlUrl(arxiv), true);
    if (!('article' in read)) return importArxivPdf(arxiv, url, args, fetch);
  }
  if (!('article' in read)) return read.outcome;
  const article = read.article;

  const html = article.titleInHtml ? article.html : `<h1>${escapeHtml(article.title)}</h1>\n${article.html}`;
  const payload = toTextFileImportPayload(html, 'html', await resolvePresentationMathConverter(html));
  const localize = deps.localizeImages
    ?? ((markdown: string) => new ImageLocalizationContext({ deadlineAt: Date.now() + IMAGE_LOCALIZATION_BUDGET_MS }).localizeMarkdown(markdown));
  const localized = await localize(payload.content);
  const prepared = buildPreparedImportRecord(
    { filePath: url, kind: 'html', sourceName: article.title },
    { content: localized.text, degradedReason: payload.degradedReason, ...importOptions(args, url) }
  );
  const result = await runWithDatabaseConnectionOwner(() => {
    const native = toNativeTextImportResult(runPreparedImport({ ...prepared, hideTitleHeading: false }));
    if (native.node_id) {
      linkLocalizedImagesToNode(native.node_id, localized.resourceReferences);
      registerNodeImageSources(native.node_id, localized.imageSources);
    }
    return withTextImportNodeMutationPatch(native);
  });
  return { kind: 'imported', result };
}
