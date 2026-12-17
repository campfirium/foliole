import { Capacitor } from '@capacitor/core';

import { completeFolderAttachmentCopy } from '../../../../../lib/core/database/companionFolderAttachmentWork';
import { recordFramedSyncResourceAvailability } from '../../../../../lib/core/database/framedSyncResourceAvailability';
import type { NodeResourceReference } from '../../../../../lib/core/database/nodeResourceReferences';
import { ar5ivHtmlUrl, arxivAbsUrl, arxivHtmlUrl, arxivPdfUrl, parseArxivLink, readArxivCitationTitle, type ArxivPaper } from '../../../../../lib/core/import/arxivLink';
import { createPreparedDesktopTextImport } from '../../../../../lib/core/import/fingerprint';
import { rewriteImportedImageReferences } from '../../../../../lib/core/import/importImageReferences';
import { resolvePresentationMathConverter } from '../../../../../lib/core/import/presentationMathConverter';
import { toTextFileImportPayload } from '../../../../../lib/core/import/textFilePayload';
import { canonicalWebLinkSource, findWebLinkLibraryTopic } from '../../../../../lib/core/import/webLinkLibraryMatch';
import { decodeWebPageBytes, extractWebPageArticle } from '../../../../../lib/core/import/webPageArticle';
import type { NativeWebLinkFallback } from '../../../../../lib/platform/nativeImportContract';
import { REMOTE_IMAGE_MAX_REDIRECTS, type RemoteFileDownload } from '../../../../../lib/platform/remoteImageResourceContract';
import { isAllowedRemoteImageHostname } from '../../../../../lib/platform/remoteImageUrlGuard';
import { INBOX_NODE_ID } from '../../../../features/nodes/model/specialNodes';
import { invalidateAttachmentResourceResolution } from '../../attachmentResources';
import { requireAvailableCompanionRuntime } from '../../companionRuntimeCapabilities';
import { FolioleCompanionSync } from '../../companionWorkspaceRuntimeRepository';
import type { SelectedImportFile } from '../../runtime/selectedFileImportContracts';

import { runCompanionHistoryMutation } from './companionFlowHistory';
import { importCompanionImageResource } from './companionImageImporter';
import { persistCompanionImportedTextWithDb } from './companionImportedText';
import { restoreCompanionBatchFromTrash } from './companionWorkspaceBatchRestore';
import { readIosCompanionDatabase } from './iosCompanionActiveDatabase';

/** A shared or pasted link either became a Topic, or says why it stays a plain link. */
export type CompanionWebLinkOutcome =
  | { kind: 'imported'; nodeId: string; notice?: 'existing' | 'restored' }
  | { kind: 'fallback'; reason: Exclude<NativeWebLinkFallback['reason'], 'existing' | 'restored' | 'paper_pdf' | 'too_large'> }
  /** An arXiv paper with no web version yet, which comes in as its PDF through the file import. */
  | { kind: 'paper'; paper: ArxivPaper; url: string };

/** What a link became, for the notice; a plain new Topic says nothing. */
export type CompanionWebLinkNotice = NativeWebLinkFallback['reason'];

export interface CompanionWebLinkDeps {
  readPage?: typeof FolioleCompanionSync.readRemoteWebPage;
  download?: typeof FolioleCompanionSync.downloadRemoteFile;
  remove?: typeof FolioleCompanionSync.removeDownloadedFile;
  readFile?: (path: string) => Promise<Blob>;
  findExisting?: (url: string) => Promise<{ deleted: boolean; nodeId: string } | null>;
  restore?: (nodeId: string) => Promise<unknown>;
  importImage?: (url: string) => Promise<{ originalName: string; storageKey: string }>;
  persist?: (prepared: ReturnType<typeof createPreparedDesktopTextImport>, extras: PersistExtras) => Promise<string>;
}

interface PersistExtras {
  imageSources: Record<string, string>;
  parentNodeId: string;
  resources: NodeResourceReference[];
}

/** Images get this long, all together, before the page is saved with the rest still remote. */
const IMAGE_BUDGET_MS = 30_000;

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
}

function isHtmlContentType(contentType: string | undefined) {
  return !contentType || /^(text\/html|application\/xhtml\+xml)\b/i.test(contentType.trim());
}

function publicUrl(value: string) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      !isAllowedRemoteImageHostname(url.hostname)) return null;
  return url.toString();
}

type PageResponse =
  | { kind: 'ok'; bytes: Uint8Array; contentType: string | undefined; finalUrl: string }
  | { kind: 'http-error'; status: number }
  | { kind: 'too-large' }
  | { kind: 'unreachable' };

async function readPage(read: NonNullable<CompanionWebLinkDeps['readPage']>, start: string): Promise<PageResponse> {
  let url = publicUrl(start);
  try {
    for (let redirect = 0; url && redirect <= REMOTE_IMAGE_MAX_REDIRECTS; redirect += 1) {
      const response = await read({ url });
      if ([301, 302, 303, 307, 308].includes(response.status) && response.location) {
        url = publicUrl(new URL(response.location, url).toString());
        continue;
      }
      if (response.tooLarge) return { kind: 'too-large' };
      if (response.status < 200 || response.status >= 300) return { kind: 'http-error', status: response.status };
      const raw = atob(response.bytesBase64 ?? '');
      return { kind: 'ok', bytes: Uint8Array.from(raw, (char) => char.charCodeAt(0)), contentType: response.contentType, finalUrl: url };
    }
  } catch { /* offline, refused or timed out */ }
  return { kind: 'unreachable' };
}

type FallbackOutcome = Extract<CompanionWebLinkOutcome, { kind: 'fallback' }>;
type ArticleRead =
  | { article: Extract<ReturnType<typeof extractWebPageArticle>, { kind: 'article' }> }
  /** The page is not there, or holds no article. */
  | { missing: true; outcome: FallbackOutcome }
  | { outcome: FallbackOutcome };

async function readArticle(read: NonNullable<CompanionWebLinkDeps['readPage']>, pageUrl: string, paperOnly: boolean):
  Promise<ArticleRead> {
  const response = await readPage(read, pageUrl);
  if (response.kind === 'unreachable') return { outcome: { kind: 'fallback', reason: 'unreachable' } };
  if (response.kind === 'too-large') return { missing: true, outcome: { kind: 'fallback', reason: 'no_article' } };
  if (response.kind === 'http-error') {
    const reason = response.status === 401 || response.status === 403 ? 'blocked' : 'unreachable';
    return response.status === 404 ? { missing: true, outcome: { kind: 'fallback', reason } } : { outcome: { kind: 'fallback', reason } };
  }
  if (!isHtmlContentType(response.contentType)) return { outcome: { kind: 'fallback', reason: 'not_web_page' } };
  const document = parsePage(response.bytes, response.contentType, response.finalUrl);
  const article = extractWebPageArticle(document, response.finalUrl, { paperOnly });
  if (article.kind === 'blocked') return { outcome: { kind: 'fallback', reason: 'blocked' } };
  if (article.kind === 'no-article') return { missing: true, outcome: { kind: 'fallback', reason: 'no_article' } };
  return { article };
}

/** Stores the article's remote images as attachments; any that fail stay remote for the reader to fetch later. */
async function localizeImages(markdown: string, importImage: NonNullable<CompanionWebLinkDeps['importImage']>) {
  const urls = new Set<string>();
  rewriteImportedImageReferences(markdown, (reference) => {
    if (/^https?:\/\//i.test(reference.destination)) urls.add(reference.destination);
    return { status: 'skipped' };
  });
  const stored = new Map<string, { originalName: string; storageKey: string }>();
  const deadline = Date.now() + IMAGE_BUDGET_MS;
  for (const url of urls) {
    if (Date.now() > deadline) break;
    try { stored.set(url, await importImage(url)); }
    catch { /* stays remote */ }
  }
  const { content } = rewriteImportedImageReferences(markdown, (reference) => {
    const image = stored.get(reference.destination);
    return image ? { status: 'imported', storageKey: image.storageKey } : { status: 'skipped' };
  });
  return {
    content,
    imageSources: Object.fromEntries([...stored].map(([url, image]) => [image.storageKey, url])),
    resources: [...new Map([...stored.values()].map((image) => [image.storageKey, {
      storage_key: image.storageKey, original_name: image.originalName, role: 'image' as const
    }])).values()]
  };
}

/** A parsed page's relative links resolve against the app's own address unless its base says where it came from. */
function parsePage(bytes: Uint8Array, contentType: string | undefined, url: string) {
  const document = new DOMParser().parseFromString(decodeWebPageBytes(bytes, contentType ?? null), 'text/html');
  const declared = document.querySelector('base[href]');
  const base = document.createElement('base');
  try { base.href = new URL(declared?.getAttribute('href') ?? '', url).toString(); }
  catch { base.href = url; }
  declared?.remove();
  document.head.prepend(base);
  return document;
}

function persistWebPage(prepared: ReturnType<typeof createPreparedDesktopTextImport>, extras: PersistExtras) {
  return runCompanionHistoryMutation(async (db) => {
    const node = await persistCompanionImportedTextWithDb(db, prepared, extras.parentNodeId, extras.resources, [],
      extras.imageSources);
    for (const resource of extras.resources) {
      invalidateAttachmentResourceResolution(resource.storage_key);
      await recordFramedSyncResourceAvailability(db, [resource.storage_key.slice(0, 64)], true);
      await completeFolderAttachmentCopy(db, resource.storage_key);
    }
    return node;
  }, { kind: 'full' }).then((node) => node.id);
}

/**
 * Fetches one public page on the phone, keeps its article (an arXiv link opens the paper's web version) and saves it
 * like an imported HTML file. A page already in the library opens instead, brought back first from Trash. The caller
 * keeps the link as a note when the outcome is a fallback.
 */
export async function importCompanionWebLink(url: string, parentNodeId = INBOX_NODE_ID,
  deps: CompanionWebLinkDeps = {}): Promise<CompanionWebLinkOutcome> {
  if (!deps.readPage) requireAvailableCompanionRuntime('remote-image-import');
  const existing = await (deps.findExisting ?? ((link: string) => readIosCompanionDatabase((db) => findWebLinkLibraryTopic(db, link))))(url);
  if (existing) {
    if (existing.deleted) await (deps.restore ?? ((nodeId: string) => restoreCompanionBatchFromTrash([{ id: nodeId }])))(existing.nodeId);
    return { kind: 'imported', nodeId: existing.nodeId, notice: existing.deleted ? 'restored' : 'existing' };
  }
  const arxiv = parseArxivLink(url);
  const read = deps.readPage ?? ((args) => FolioleCompanionSync.readRemoteWebPage(args));
  let page = await readArticle(read, arxiv ? arxivHtmlUrl(arxiv) : url, Boolean(arxiv));
  if (arxiv && 'missing' in page) {
    // arXiv has no web version: ar5iv often converted the paper anyway, and only then does the PDF come in.
    page = await readArticle(read, ar5ivHtmlUrl(arxiv), true);
    if (!('article' in page)) return { kind: 'paper', paper: arxiv, url };
  }
  if (!('article' in page)) return page.outcome;
  const article = page.article;

  const html = article.titleInHtml ? article.html : `<h1>${escapeHtml(article.title)}</h1>\n${article.html}`;
  const payload = toTextFileImportPayload(html, 'html', await resolvePresentationMathConverter(html));
  const images = await localizeImages(payload.content, deps.importImage ?? importCompanionImageResource);
  const prepared = createPreparedDesktopTextImport({
    ...payload, content: images.content, fileName: article.title, filePath: url, kind: 'html',
    hideTitleHeadingOverride: false, importedAt: new Date().toISOString(),
    // The same page shared again, from any arXiv form or with other tracking parameters, finds this Topic.
    sourceIdentity: crypto.randomUUID(), sourceLocator: canonicalWebLinkSource(url), sourceTrackingMode: 'untracked',
    titleStrategy: 'heading'
  });
  const nodeId = await (deps.persist ?? persistWebPage)(prepared,
    { imageSources: images.imageSources, parentNodeId, resources: images.resources });
  return { kind: 'imported', nodeId };
}

export type CompanionPaperDownload =
  | { kind: 'file'; file: SelectedImportFile; dispose(): Promise<void> }
  | { kind: 'fallback'; reason: 'not_web_page' | 'too_large' | 'unreachable' };

function readDownloadedFile(path: string) {
  return fetch(Capacitor.convertFileSrc(path)).then((response) => {
    if (!response.ok) throw new Error('downloaded_file_unreadable');
    return response.blob();
  });
}

/**
 * Downloads an arXiv paper's PDF, up to 50 MB, to a local file the host keeps until dispose, and offers it to the file
 * import named after the paper's title. The bytes reach the page through the file's local address, never the bridge.
 */
export async function downloadCompanionArxivPdf(paper: ArxivPaper, url: string,
  deps: Pick<CompanionWebLinkDeps, 'download' | 'readFile' | 'readPage' | 'remove'> = {}): Promise<CompanionPaperDownload> {
  const abstract = await readPage(deps.readPage ?? ((args) => FolioleCompanionSync.readRemoteWebPage(args)), arxivAbsUrl(paper));
  const title = abstract.kind === 'ok' ? readArxivCitationTitle(new TextDecoder().decode(abstract.bytes.subarray(0, 64 * 1024))) : null;
  const download = deps.download ?? ((args) => FolioleCompanionSync.downloadRemoteFile(args));
  const remove = deps.remove ?? ((args) => FolioleCompanionSync.removeDownloadedFile(args));
  let response: RemoteFileDownload | null = null;
  try {
    let target = publicUrl(arxivPdfUrl(paper));
    for (let redirect = 0; target && redirect <= REMOTE_IMAGE_MAX_REDIRECTS; redirect += 1) {
      const answer = await download({ url: target });
      if ([301, 302, 303, 307, 308].includes(answer.status) && answer.location) {
        target = publicUrl(new URL(answer.location, target).toString());
        continue;
      }
      response = answer;
      break;
    }
  } catch { /* offline, refused or timed out */ }
  if (response?.tooLarge) return { kind: 'fallback', reason: 'too_large' };
  const path = response && response.status >= 200 && response.status < 300 ? response.path : undefined;
  if (!path) return { kind: 'fallback', reason: 'unreachable' };
  const dispose = () => remove({ path }).catch(() => undefined);
  try {
    const blob = await (deps.readFile ?? readDownloadedFile)(path);
    const head = new TextDecoder('latin1').decode(new Uint8Array(await blob.slice(0, 1024).arrayBuffer()));
    if (!head.includes('%PDF-')) {
      await dispose();
      return { kind: 'fallback', reason: 'not_web_page' };
    }
    const file: SelectedImportFile = {
      name: `${title ?? paper.id}.pdf`, size: blob.size, arrayBuffer: () => blob.arrayBuffer(),
      slice: (start, end) => blob.slice(start, end), sourceLocator: canonicalWebLinkSource(url)
    };
    return { kind: 'file', file, dispose };
  } catch {
    await dispose();
    return { kind: 'fallback', reason: 'unreachable' };
  }
}
