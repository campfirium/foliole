import { decodeXmlEntities } from '../../lib/core/feed/feedXml.js';
import { parseArxivLink } from '../../lib/core/import/arxivLink.js';
import type { PageSelection } from '../../lib/core/import/pageSelectionLocator.js';
import { parseYoutubeVideoId } from '../../lib/core/import/youtubeLink.js';
import type { NativeNodeMutationPatchResult, NativeWebLinkFallback } from '../../lib/platform/nativeContract.js';
import type { WebLinkContentDeps } from '../import/webLinkContent.js';
import { runWebLinkImport } from '../import/webLinkImport.js';
import { openWebLinkLibraryTopic, peekWebLinkLibraryTopic } from '../import/webLinkLibrary.js';
import { canUpdateFromWebPage, updateFromWebPage } from '../import/webLinkUpdate.js';
import type { WebPage } from '../import/webPageRead.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';
import { scheduleMirrorSync } from '../mirror/mirrorSyncScheduler.js';

import { addClippedHighlight, type ClipHighlightOutcome } from './clipperHighlight.js';

/** A page as the browser shows it, sent by the clipper extension. */
export interface ClippedPage {
  html: string;
  /** The user asked to bring the article back from the trash. */
  restore: boolean;
  /** The user asked for another article although the library holds this page. */
  saveCopy: boolean;
  /** Text the user had selected on the page, kept as a highlight. */
  selection?: PageSelection;
  /** The user asked to replace the text of the saved article with the page as it is now. */
  update?: boolean;
  url: string;
}

export interface ClipOutcome {
  /** The article already there can be updated from the page. */
  can_update?: true;
  /** What became of the selected text; absent when none was sent or the page has no article. */
  highlight?: ClipHighlightOutcome;
  node_id: string | null;
  /** `saved`, or why the page is not a new article. */
  status: 'in_trash' | 'restored' | 'saved' | 'updated' | NativeWebLinkFallback['reason'];
}

export interface ClipperImportDeps extends Pick<WebLinkContentDeps, 'localizeImages'> {
  /** Shows the new article in the open windows. */
  notifyImported: (importId: string, patch?: NativeNodeMutationPatchResult | null) => void;
}

/** The sent page, in the form a download of it would have. */
export function toWebPage({ html, url }: Pick<ClippedPage, 'html' | 'url'>): WebPage {
  return {
    bytes: new TextEncoder().encode(html), contentType: 'text/html; charset=utf-8', etag: null, finalUrl: url, kind: 'ok', lastModified: null
  };
}

/**
 * Imports the page the user has open the way its link would be, reading the sent HTML in place of a download.
 * A page the library or its trash already holds is only reported, unless the user asked for a copy or to have it restored.
 * Selected text becomes a highlight of the article, whether the article is new or already there.
 * An arXiv paper still comes from its web version, whichever of its pages is open, and a YouTube video from its transcript.
 */
export async function importClippedPage(page: ClippedPage, deps: ClipperImportDeps): Promise<ClipOutcome> {
  const outcome = await importArticle(page, deps);
  if (!page.selection || !outcome.node_id || outcome.status === 'in_trash' || page.update) return outcome;
  return { ...outcome, highlight: await addClippedHighlight(outcome.node_id, page.selection) };
}

/** The title of an open video, without the unread count and site name YouTube adds around it. */
function readVideoTitle(html: string) {
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '';
  return decodeXmlEntities(title).replace(/^\(\d+\+?\)\s*/, '').replace(/\s*-\s*YouTube$/, '').trim();
}

/** Has the sent page read in place of a download. */
export function sentPageDeps(page: Pick<ClippedPage, 'html' | 'url'>, { localizeImages }: Pick<ClipperImportDeps, 'localizeImages'> = {}): WebLinkContentDeps {
  return {
    ...(localizeImages ? { localizeImages } : {}),
    ...(parseArxivLink(page.url) ? {} : { fetchPage: async () => toWebPage(page) }),
    ...(parseYoutubeVideoId(page.url) ? { knownTitle: readVideoTitle(page.html) } : {})
  };
}

async function updateArticle(page: ClippedPage, nodeId: string, deps: ClipperImportDeps): Promise<ClipOutcome> {
  const update = await updateFromWebPage(page.url, nodeId, sentPageDeps(page, deps));
  if (update.kind === 'fallback') return { node_id: null, status: update.reason };
  const nodeIds = [nodeId, ...update.movedHighlightIds];
  scheduleMirrorSync(nodeIds);
  notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds } });
  return { node_id: nodeId, status: 'updated' };
}

async function importArticle(page: ClippedPage, deps: ClipperImportDeps): Promise<ClipOutcome> {
  const { notifyImported } = deps;
  const existing = page.saveCopy ? null : await peekWebLinkLibraryTopic(page.url);
  if (existing?.deleted && page.restore) {
    const topic = await openWebLinkLibraryTopic(page.url);
    if (topic) return { node_id: topic.nodeId, status: 'restored' };
  }
  if (existing?.deleted) return { node_id: existing.nodeId, status: 'in_trash' };
  if (existing) {
    const canUpdate = await canUpdateFromWebPage(existing.nodeId);
    if (canUpdate && page.update) return updateArticle(page, existing.nodeId, deps);
    return { node_id: existing.nodeId, status: 'existing', ...(canUpdate ? { can_update: true } : {}) };
  }
  const outcome = await runWebLinkImport(page.url, undefined, {
    findExisting: async () => null,
    ...sentPageDeps(page, deps)
  });
  if (outcome.kind === 'fallback') return { node_id: null, status: outcome.fallback.reason };
  const { import_id: importId, node_id: nodeId, node_mutation_patch: patch, web_link_fallback: notice } = outcome.result;
  if (!nodeId) return { node_id: null, status: 'no_article' };
  notifyImported(importId, patch);
  return { node_id: nodeId, status: notice?.reason ?? 'saved' };
}
