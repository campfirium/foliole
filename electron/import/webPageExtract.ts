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

const HEAD_ELEMENTS = new Set(['BASE', 'LINK', 'META', 'SCRIPT', 'STYLE', 'TITLE']);

/** Puts what stands directly under the root into a head and a body, as a browser does when a page leaves the tags out. */
function addMissingBody(document: Document, root: Element) {
  const nodes = Array.from(root.childNodes).filter((node) => node.nodeName.toUpperCase() !== 'HEAD');
  const firstContent = nodes.findIndex((node) => node.nodeType === 3 ? Boolean(node.textContent?.trim())
    : node.nodeType === 1 && !HEAD_ELEMENTS.has(node.nodeName.toUpperCase()));
  const contentStart = firstContent < 0 ? nodes.length : firstContent;
  document.head.append(...nodes.slice(0, contentStart));
  document.body.append(...nodes.slice(contentStart));
}

/**
 * Writes attribute names in lower case, as a browser does. linkedom keeps `CLASS="post"` as written, and no
 * selector would find it.
 */
function lowerAttributeNames(document: Document) {
  for (const element of Array.from(document.querySelectorAll('*'))) {
    for (const { name, value } of Array.from(element.attributes)) {
      const lower = name.toLowerCase();
      if (lower === name || element.closest('svg')) continue;
      element.removeAttribute(name);
      if (!element.hasAttribute(lower)) element.setAttribute(lower, value);
    }
  }
}

/**
 * Parses a fetched page with linkedom, which keeps a page without `<html>` or `<body>` tags as it was written.
 * `forSelectors` prepares it for a custom rule's selectors; the automatic detection does not need it.
 */
export function parseWebPage(input: Pick<WebPageExtractInput, 'bytes' | 'contentType' | 'rule'>, forSelectors = Boolean(input.rule)): Document {
  const html = decodeWebPageBytes(input.bytes, input.contentType);
  let document = parseHTML(html).document as unknown as Document;
  if (document.documentElement?.tagName.toUpperCase() !== 'HTML') {
    document = parseHTML(`<html>${html.replace(/<!doctype[^>]*>/i, '')}</html>`).document as unknown as Document;
  }
  const root = document.documentElement;
  if (!Array.from(root.children).some((child) => child.tagName.toUpperCase() === 'BODY')) addMissingBody(document, root);
  if (forSelectors) lowerAttributeNames(document);
  return document;
}

/** Finds the article of a fetched page. */
export function extractWebPage(input: WebPageExtractInput): WebPageArticleResult {
  return extractWebPageArticle(parseWebPage(input), input.url, {
    paperOnly: input.paperOnly === true, rule: input.rule ?? null
  });
}
