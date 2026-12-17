import { defaultTreeAdapter, parse, parseFragment, serialize, serializeOuter } from 'parse5';

import { sanitizeSvgText } from '../../../platform/svgSanitizer.js';

import { isHtmlElement, type HtmlElement, type HtmlNode } from './epubParse5.js';

function collectImageSources(node: HtmlNode, sources: string[] = []) {
  if (isHtmlElement(node) && node.tagName === 'image') {
    const href = node.attrs.find((attribute) => attribute.name === 'href')?.value;
    if (href) sources.push(href);
  }
  if ('childNodes' in node) node.childNodes.forEach((child) => collectImageSources(child, sources));
  return sources;
}

function buildImageElement(source: string) {
  const fragment = parseFragment('<img>');
  const image = fragment.childNodes[0] as HtmlElement;
  image.attrs = [{ name: 'src', value: source }];
  return image;
}

function attributeValue(node: HtmlElement, name: string) {
  return node.attrs.find((attribute) => attribute.name === name)?.value;
}

function collectIds(node: HtmlNode, ids: Map<string, HtmlElement> = new Map()) {
  if (isHtmlElement(node)) {
    const id = attributeValue(node, 'id');
    if (id && !ids.has(id)) ids.set(id, node);
  }
  if ('childNodes' in node) node.childNodes.forEach((child) => collectIds(child, ids));
  return ids;
}

const MAX_BORROWED_DEFINITION_CHARS = 2_000_000;

/**
 * Serializes one drawing as a document of its own. Drawings that reuse shapes defined elsewhere on the page
 * (MathJax's shared glyph cache does) would lose them once cut out, so the shapes they reference are
 * copied in as definitions.
 */
function serializeStandaloneSvg(svg: HtmlElement, ids: ReadonlyMap<string, HtmlElement>) {
  const text = serializeOuter(svg).replaceAll('&nbsp;', '&#160;');
  let borrowed = '';
  const taken = new Set<string>();
  for (let round = 0; round < 20; round += 1) {
    const combined = text + borrowed;
    const defined = new Set([...combined.matchAll(/\sid="([^"]+)"/gu)].map((match) => match[1]!));
    const missing = new Set([...combined.matchAll(/(?:href="#|url\(#)([^")]+)/gu)].map((match) => match[1]!));
    let grew = false;
    for (const id of missing) {
      const source = ids.get(id);
      if (defined.has(id) || taken.has(id) || !source) continue;
      taken.add(id);
      borrowed += serializeOuter(source).replaceAll('&nbsp;', '&#160;');
      grew = true;
    }
    if (!grew || borrowed.length > MAX_BORROWED_DEFINITION_CHARS) break;
  }
  if (!borrowed) return text;
  const close = text.lastIndexOf('</svg>');
  return close < 0 ? text : `${text.slice(0, close)}<defs>${borrowed}</defs>${text.slice(close)}`;
}

function drawsSomething(svgText: string) {
  const visible = svgText.replace(/<defs[\s>][\s\S]*?<\/defs>/gu, '').replace(/<symbol[\s>][\s\S]*?<\/symbol>/gu, '');
  return /<(?:path|rect|circle|ellipse|line|polyline|polygon|text|use|image)[\s>/]/u.test(visible);
}

function hashText(text: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export type RegisterInlineSvg = (name: string, bytes: Uint8Array) => void;

function replaceSvgElements(node: HtmlNode, ids: ReadonlyMap<string, HtmlElement>, register: RegisterInlineSvg | undefined) {
  if (!('childNodes' in node)) return;
  for (const child of [...node.childNodes]) {
    if (!isHtmlElement(child) || child.tagName !== 'svg') {
      replaceSvgElements(child, ids, register);
      continue;
    }
    const sources = collectImageSources(child);
    if (sources.length > 0) {
      for (const source of sources) {
        defaultTreeAdapter.insertBefore(node, buildImageElement(source), child);
      }
      defaultTreeAdapter.detachNode(child);
      continue;
    }
    if (!register || /display\s*:\s*none/iu.test(attributeValue(child, 'style') ?? '')) continue;
    const clean = sanitizeSvgText(serializeStandaloneSvg(child, ids));
    if (!clean || !drawsSomething(clean)) continue;
    const name = `foliole-inline-${hashText(clean)}.svg`;
    register(name, new TextEncoder().encode(clean));
    defaultTreeAdapter.insertBefore(node, buildImageElement(name), child);
    defaultTreeAdapter.detachNode(child);
  }
}

/**
 * EPUB covers and plates often wrap a bitmap in SVG, which the Markdown conversion cannot read.
 * Other drawings written into the page become SVG images named next to it when a way to keep them is given.
 */
export function inlineEpubSvgImages(html: string, register?: RegisterInlineSvg) {
  if (!/<svg[\s>]/i.test(html)) return html;
  const document = parse(html);
  replaceSvgElements(document, collectIds(document), register);
  return serialize(document);
}
