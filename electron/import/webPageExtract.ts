import { parseHTML } from 'linkedom';

import { decodeWebPageBytes, extractWebPageArticle, type WebPageArticleResult } from '../../lib/core/import/webPageArticle.js';
import type { WebPageRule } from '../../lib/core/import/webPageRule.js';

export interface WebPageExtractInput {
  bytes: Uint8Array;
  contentType: string | null;
  /** Only a LaTeXML paper counts, for an arXiv web version. */
  paperOnly?: boolean;
  /** The custom rule covering `url`. */
  rule?: WebPageRule | null;
  url: string;
}

/** Parses a fetched page with linkedom and finds its article. */
export function extractWebPage(input: WebPageExtractInput): WebPageArticleResult {
  const { document } = parseHTML(decodeWebPageBytes(input.bytes, input.contentType));
  return extractWebPageArticle(document as unknown as Document, input.url, {
    paperOnly: input.paperOnly === true, rule: input.rule ?? null
  });
}
