import { arxivHtmlUrl, parseArxivLink } from '../../lib/core/import/arxivLink.js';
import { resolvePresentationMathConverter } from '../../lib/core/import/presentationMathConverter.js';
import { toTextFileImportPayload } from '../../lib/core/import/textFilePayload.js';
import type { WebPageArticleResult } from '../../lib/core/import/webPageArticle.js';
import type { NativeTextImportArgs, NativeTextImportResult, NativeWebLinkFallback } from '../../lib/platform/nativeContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { runPreparedImport } from '../database/importPipeline.js';
import { registerNodeImageSources } from '../database/nodeImageSources.js';
import { FeedHttpError, requestFeed, type FeedFetch } from '../feed/feedHttp.js';
import { buildPreparedImportRecord } from '../ipc/importPreparedRecord.js';
import { importTargetParentNodeProps, resolveImportHighlightPolicy, resolveImportNodeTitleStrategy } from '../ipc/importSourcePipeline.js';
import { toNativeTextImportResult } from '../ipc/importTextFile.js';

import { ImageLocalizationContext, linkLocalizedImagesToNode } from './imageLocalizationContext.js';
import { withTextImportNodeMutationPatch } from './importNodeMutationPatch.js';
import type { WebPageExtractInput } from './webPageExtract.js';
import { extractWebPageOffMainThread } from './webPageWorkerClient.js';

const PAGE_ACCEPT = 'text/html, application/xhtml+xml;q=0.9, */*;q=0.1';
const IMAGE_LOCALIZATION_BUDGET_MS = 30_000;

export interface WebLinkImportDeps {
  extract?: (input: WebPageExtractInput) => Promise<WebPageArticleResult>;
  fetch?: FeedFetch;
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

async function fetchPage(fetch: FeedFetch, url: string) {
  try {
    return await requestFeed(fetch, { accept: PAGE_ACCEPT, allowPrivateNetwork: false, url }, Date.now());
  } catch (error) {
    return { kind: 'network-error' as const, message: error instanceof FeedHttpError || error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Fetches one public page, keeps its article and imports it the way a saved HTML page is imported, with
 * the images stored as attachments. Anything short of an article answers why, so the caller can keep the
 * link as a plain note instead.
 */
export async function runWebLinkImport(url: string, args: NativeTextImportArgs | undefined, deps: WebLinkImportDeps = {}):
  Promise<WebLinkImportOutcome> {
  // An arXiv abstract or PDF link opens the paper's web version, whose formulas carry TeX.
  const arxiv = parseArxivLink(url);
  const response = await fetchPage(deps.fetch ?? globalThis.fetch, arxiv ? arxivHtmlUrl(arxiv) : url);
  if (response.kind === 'network-error') return { fallback: { reason: 'unreachable' }, kind: 'fallback' };
  if (response.kind === 'not-modified') return { fallback: { reason: 'no_article' }, kind: 'fallback' };
  if (response.kind === 'http-error') {
    const status = response.status;
    return { fallback: { reason: status === 401 || status === 403 ? 'blocked' : 'unreachable', status }, kind: 'fallback' };
  }
  if (!isHtmlContentType(response.contentType)) return { fallback: { reason: 'not_web_page' }, kind: 'fallback' };
  const extract = deps.extract ?? extractWebPageOffMainThread;
  const article = await extract({ bytes: response.bytes, contentType: response.contentType, paperOnly: Boolean(arxiv), url: response.finalUrl });
  if (article.kind === 'blocked') return { fallback: { reason: 'blocked' }, kind: 'fallback' };
  if (article.kind === 'no-article') return { fallback: { reason: 'no_article' }, kind: 'fallback' };

  const html = article.titleInHtml ? article.html : `<h1>${escapeHtml(article.title)}</h1>\n${article.html}`;
  const payload = toTextFileImportPayload(html, 'html', await resolvePresentationMathConverter(html));
  const localize = deps.localizeImages
    ?? ((markdown: string) => new ImageLocalizationContext({ deadlineAt: Date.now() + IMAGE_LOCALIZATION_BUDGET_MS }).localizeMarkdown(markdown));
  const localized = await localize(payload.content);
  const importedAt = new Date().toISOString();
  const prepared = buildPreparedImportRecord(
    { filePath: url, kind: 'html', sourceName: article.title },
    {
      content: localized.text,
      degradedReason: payload.degradedReason,
      highlightPolicy: resolveImportHighlightPolicy(args),
      importedAt,
      sourceLocator: url,
      sourceTrackingMode: 'untracked',
      ...importTargetParentNodeProps(args),
      titleStrategy: args?.title_strategy ? resolveImportNodeTitleStrategy(args) : 'heading'
    }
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
