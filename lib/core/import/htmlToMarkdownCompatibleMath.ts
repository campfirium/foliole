import { serializeOuter, type DefaultTreeAdapterTypes } from 'parse5';

import { getAttribute, normalizeTextNode } from './htmlToMarkdownCompatibleUtils.js';
import type { PresentationMathConverter } from './presentationMathConverter.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;

const TEX_ENCODINGS = new Set(['application/x-tex', 'application/x-latex', 'text/x-tex', 'text/x-latex', 'tex', 'latex']);
const ANNOTATION_TAGS = new Set(['annotation', 'annotation-xml']);

export interface MathRenderResult {
  degraded: boolean;
  markdown: string;
}

function isElement(node: HtmlNode): node is HtmlElement {
  return 'tagName' in node;
}

/** The element name without a namespace prefix: publisher EPUBs write `<m:math>` and `<mml:mi>`. */
function localName(node: HtmlElement) {
  return node.tagName.slice(node.tagName.indexOf(':') + 1);
}

export function isMathElement(node: HtmlNode): boolean {
  return isElement(node) && localName(node) === 'math';
}

function textOf(node: HtmlNode): string {
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterTypes.TextNode).value;
  return 'childNodes' in node ? node.childNodes.map(textOf).join('') : '';
}

function findTexAnnotation(node: HtmlNode): string | null {
  if (!isElement(node)) return null;
  if (localName(node) === 'annotation' && TEX_ENCODINGS.has(getAttribute(node, 'encoding')?.trim().toLowerCase() ?? '')) {
    return textOf(node);
  }
  for (const child of node.childNodes) {
    const tex = findTexAnnotation(child);
    if (tex !== null) return tex;
  }
  return null;
}

/** Readable fallback: the presentation text without annotations. */
function presentationText(node: HtmlNode): string {
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterTypes.TextNode).value;
  if (isElement(node) && ANNOTATION_TAGS.has(localName(node))) return '';
  return 'childNodes' in node ? node.childNodes.map(presentationText).join('') : '';
}

/** Escapes a `$` that is not already escaped (an even number of backslashes before it), keeping Markdown delimiters intact. */
export function escapeBareTexDollars(tex: string) {
  return tex.replace(/(\\*)\$/g, (match: string, slashes: string) => (slashes.length % 2 === 0 ? `${slashes}\\$` : match));
}

function isDisplayMath(node: HtmlElement) {
  return getAttribute(node, 'display')?.trim().toLowerCase() === 'block'
    || getAttribute(node, 'mode')?.trim().toLowerCase() === 'display';
}

/**
 * TeX source order: a TeX annotation, then alttext, then the presentation markup converted; null when all fail. A
 * TeX source KaTeX cannot draw gives way to the converted markup when that draws.
 */
function resolveMathTex(node: HtmlElement, convert?: PresentationMathConverter) {
  const tex = findTexAnnotation(node) ?? getAttribute(node, 'alttext');
  if (!tex?.trim()) return convert?.(serializeOuter(node)) ?? null;
  const renders = convert?.rendersTex;
  if (!renders) return tex;
  // Judged as saved, with bare dollars escaped: `\text{3$\times$3}` then no longer draws.
  const draws = (candidate: string) => renders(escapeBareTexDollars(candidate));
  if (draws(tex)) return tex;
  // LaTeXML writes `\begin{array}[]{c}`, whose empty position option KaTeX refuses; the author's TeX is kept when that is all.
  const repaired = tex.replace(/\\begin\{array\}\[[tbc]?\]/g, '\\begin{array}');
  if (repaired !== tex && draws(repaired)) return repaired;
  const converted = convert(serializeOuter(node));
  return converted && draws(converted) ? converted : tex;
}

/** The formula's TeX with bare dollars escaped and whitespace collapsed to one line, or null without a TeX source. */
export function readMathTex(node: HtmlElement, convert?: PresentationMathConverter) {
  const tex = resolveMathTex(node, convert);
  return tex === null ? null : escapeBareTexDollars(tex).replace(/\s+/g, ' ').trim();
}

export function renderMathElement(node: HtmlElement, convert?: PresentationMathConverter): MathRenderResult {
  const tex = resolveMathTex(node, convert);
  if (tex === null) {
    return { degraded: true, markdown: normalizeTextNode(presentationText(node)).trim() };
  }
  const escaped = escapeBareTexDollars(tex);
  if (isDisplayMath(node)) {
    const lines = escaped.split('\n').map((line) => line.trim()).filter(Boolean);
    return { degraded: false, markdown: `\n\n$$\n${lines.join('\n')}\n$$\n\n` };
  }
  return { degraded: false, markdown: `$${escaped.replace(/\s+/g, ' ').trim()}$` };
}
