import { parseFragment, serialize, type DefaultTreeAdapterTypes } from 'parse5';

import { convertHtmlToMarkdownCompatible } from '../import/htmlToMarkdownCompatible.js';
import { BLOCK_TAGS } from '../import/htmlToMarkdownCompatibleUtils.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;
type HtmlParentNode = DefaultTreeAdapterTypes.ParentNode;
type HtmlChildNode = DefaultTreeAdapterTypes.ChildNode;

/** Elements removed together with everything inside them. */
const REMOVED_TAGS = new Set([
  'base', 'button', 'canvas', 'dialog', 'embed', 'form', 'frame', 'frameset', 'iframe', 'input', 'link',
  'meta', 'noscript', 'object', 'option', 'portal', 'script', 'select', 'style', 'svg', 'template', 'textarea'
]);
const MEDIA_TAGS = new Set(['audio', 'source', 'track', 'video']);
/** Where pages keep the address of an image that loads while scrolling. */
const LAZY_SOURCE_ATTRIBUTES = ['data-src', 'data-original', 'data-lazy-src', 'data-actualsrc'];
/** Besides blocks, what keeps the words on both sides apart in plain text. */
const TEXT_SEPARATING_TAGS = new Set(['br', 'caption', 'td', 'th', 'tr']);
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const IMAGE_PROTOCOLS = new Set(['http:', 'https:']);

function isElement(node: HtmlNode): node is HtmlElement {
  return 'tagName' in node;
}

function attribute(node: HtmlElement, name: string) {
  return node.attrs.find((attr) => attr.name === name)?.value ?? null;
}

function setAttribute(node: HtmlElement, name: string, value: string | null) {
  node.attrs = node.attrs.filter((attr) => attr.name !== name);
  if (value !== null) node.attrs.push({ name, value });
}

function isHidden(node: HtmlElement) {
  if (node.attrs.some((attr) => attr.name === 'hidden')) return true;
  if (attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true') return true;
  const style = attribute(node, 'style')?.toLowerCase().replace(/\s+/g, '') ?? '';
  return /(^|;)display:none/.test(style) || /(^|;)visibility:hidden/.test(style);
}

function httpBase(baseUrl: string | null) {
  if (!baseUrl) return null;
  try {
    const parsed = new URL(baseUrl);
    return IMAGE_PROTOCOLS.has(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Resolves and filters a URL taken from feed content. Relative URLs are
 * completed only against an http(s) article link; unparsable URLs and any
 * scheme outside `allowed` (including `data:`) are dropped.
 */
export function sanitizeFeedUrl(value: string | null | undefined, baseUrl: string | null, allowed: 'link' | 'image') {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const protocols = allowed === 'link' ? LINK_PROTOCOLS : IMAGE_PROTOCOLS;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    const base = httpBase(baseUrl);
    if (!base) return null;
    try {
      parsed = new URL(trimmed, base);
    } catch {
      return null;
    }
  }
  return protocols.has(parsed.protocol) ? parsed.toString() : null;
}

function cleanChildren(parent: HtmlParentNode, baseUrl: string | null) {
  const kept: HtmlChildNode[] = [];
  for (const child of parent.childNodes) {
    if (child.nodeName === '#comment' || child.nodeName === '#documentType') continue;
    if (!isElement(child)) {
      kept.push(child);
      continue;
    }
    const tag = child.tagName;
    if (REMOVED_TAGS.has(tag) || isHidden(child)) continue;
    if (MEDIA_TAGS.has(tag)) {
      // Media players are not rendered; keep only a safe source reference.
      setAttribute(child, 'src', sanitizeFeedUrl(attribute(child, 'src'), baseUrl, 'link'));
      setAttribute(child, 'data', null);
      setAttribute(child, 'href', null);
    }
    if (tag === 'a') setAttribute(child, 'href', sanitizeFeedUrl(attribute(child, 'href'), baseUrl, 'link'));
    if (tag === 'img') {
      const src = [attribute(child, 'src'), ...LAZY_SOURCE_ATTRIBUTES.map((name) => attribute(child, name))]
        .map((value) => sanitizeFeedUrl(value, baseUrl, 'image')).find(Boolean);
      if (!src) continue;
      setAttribute(child, 'src', src);
      setAttribute(child, 'srcset', null);
    }
    cleanChildren(child, baseUrl);
    kept.push(child);
  }
  parent.childNodes = kept;
}

/** Removes active, hidden and unsafe content from feed HTML. */
export function sanitizeFeedHtml(html: string, baseUrl: string | null) {
  const fragment = parseFragment(html);
  cleanChildren(fragment, baseUrl);
  return serialize(fragment);
}

export function feedHtmlToMarkdown(html: string, baseUrl: string | null) {
  return convertHtmlToMarkdownCompatible(sanitizeFeedHtml(html, baseUrl)).content;
}

export function feedHtmlToPlainText(html: string, baseUrl: string | null) {
  const fragment = parseFragment(sanitizeFeedHtml(html, baseUrl));
  const parts: string[] = [];
  const walk = (node: HtmlNode) => {
    if (node.nodeName === '#text') parts.push((node as DefaultTreeAdapterTypes.TextNode).value);
    if ('childNodes' in node) {
      for (const child of node.childNodes) walk(child);
      if (isElement(node) && (BLOCK_TAGS.has(node.tagName) || TEXT_SEPARATING_TAGS.has(node.tagName))) parts.push(' ');
    }
  };
  walk(fragment);
  return parts.join('').replace(/\s+/g, ' ').trim();
}

const CJK_PATTERN = /[぀-ヿ㐀-䶿一-鿿가-힯豈-﫿]/g;

/** Counts CJK characters individually and other text by whitespace words. */
export function countFeedWords(text: string) {
  const cjk = text.match(CJK_PATTERN)?.length ?? 0;
  const rest = text.replace(CJK_PATTERN, ' ').match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  return cjk + rest;
}
