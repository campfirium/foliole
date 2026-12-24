import { parseArxivLink } from '../../lib/core/import/arxivLink.js';
import type { NativeNodeMutationPatchResult, NativeWebLinkFallback } from '../../lib/platform/nativeContract.js';
import { runWebLinkImport, type WebLinkImportDeps } from '../import/webLinkImport.js';

/** A page as the browser shows it, sent by the clipper extension. */
export interface ClippedPage {
  html: string;
  url: string;
}

export interface ClipOutcome {
  node_id: string | null;
  /** `saved`, or why the page is not a new article. */
  status: 'saved' | NativeWebLinkFallback['reason'];
}

export interface ClipperImportDeps extends Pick<WebLinkImportDeps, 'localizeImages'> {
  /** Shows the new article in the open windows. */
  notifyImported: (importId: string, patch?: NativeNodeMutationPatchResult | null) => void;
}

/**
 * Imports the page the user has open the way its link would be, reading the sent HTML in place of a download.
 * An arXiv paper still comes from its web version, whichever of its pages is open.
 */
export async function importClippedPage(page: ClippedPage, deps: ClipperImportDeps): Promise<ClipOutcome> {
  const { localizeImages, notifyImported } = deps;
  const outcome = await runWebLinkImport(page.url, undefined, {
    ...(localizeImages ? { localizeImages } : {}),
    ...(parseArxivLink(page.url) ? {} : {
      fetchPage: async () => ({
        bytes: new TextEncoder().encode(page.html), contentType: 'text/html; charset=utf-8', etag: null, finalUrl: page.url,
        kind: 'ok' as const, lastModified: null
      })
    })
  });
  if (outcome.kind === 'fallback') return { node_id: null, status: outcome.fallback.reason };
  const { import_id: importId, node_id: nodeId, node_mutation_patch: patch, web_link_fallback: notice } = outcome.result;
  if (!nodeId) return { node_id: null, status: 'no_article' };
  notifyImported(importId, patch);
  return { node_id: nodeId, status: notice?.reason ?? 'saved' };
}
