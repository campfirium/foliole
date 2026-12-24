import type { DefaultTreeAdapterTypes } from 'parse5';

import { getAttribute, isBlockNode } from './htmlToMarkdownCompatibleUtils.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;

const FOOTNOTE_ATTRIBUTE_PATTERN = /(?:^|[^a-z])(annot|annotation|note|noteref|footnote|footnoteref|fn|fnref)(?:[^a-z]|$)/i;
const SUPERSCRIPT_NUMBER_PATTERN = /^[+\-\u2212\u2013]?\d+[+\-\u2212\u2013]?$/;
const SUPERSCRIPT_CHARACTERS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '\u2212': '⁻', '\u2013': '⁻'
};

/**
 * A superscript only raises its text. It is a footnote marker when it is linked, marked as a note or bracketed;
 * any other number is a power, a unit or an unmarked reference, and stays a small number.
 */
export function renderSuperscriptNumber(node: HtmlElement) {
  if (node.tagName !== 'sup') return null;
  const label = normalizeFootnoteLabel(getNodeText(node));
  return label && isFootnoteSuperscript(node) ? `^[${label}]` : raiseNumber(node);
}

function raiseNumber(node: HtmlElement) {
  // Separate elements read with a space between them, which a sign and its number do not have.
  const text = getNodeText(node).replace(/(?<=^[+\-\u2212\u2013]) | (?=[+\-\u2212\u2013]$)/g, '');
  return SUPERSCRIPT_NUMBER_PATTERN.test(text)
    ? [...text].map((character) => SUPERSCRIPT_CHARACTERS[character]).join('')
    : null;
}

export function isFootnoteSuperscript(node: HtmlElement) {
  if (/^\[.+\]$/.test(getNodeText(node))) return true;
  let marked = false;
  walkNodes([node], (inner) => {
    if ('tagName' in inner && isLinkedOrMarked(inner)) marked = true;
  });
  for (let parent = node.parentNode; !marked && parent && 'tagName' in parent && !isBlockNode(parent); parent = parent.parentNode) {
    marked = isLinkedOrMarked(parent);
  }
  return marked;
}

function isLinkedOrMarked(node: HtmlElement) {
  return (node.tagName === 'a' && Boolean(getAttribute(node, 'href'))) || hasFootnoteLikeSignals(node);
}

export function hasFootnoteLikeSignals(node: HtmlElement) {
  const attributeValues = node.attrs.flatMap((attribute) => [attribute.name, attribute.value]);
  return attributeValues.some((value) => FOOTNOTE_ATTRIBUTE_PATTERN.test(value));
}

export function walkNodes(nodes: HtmlNode[], visit: (node: HtmlNode) => void) {
  for (const node of nodes) {
    visit(node);
    if ('childNodes' in node) {
      walkNodes(node.childNodes, visit);
    }
  }
}

export function getNodeText(node: HtmlNode): string {
  if (node.nodeName === '#text') {
    return 'value' in node ? normalizeWhitespace(node.value) : '';
  }
  if (!('childNodes' in node)) {
    return '';
  }
  return normalizeWhitespace(node.childNodes.reduce((text, child) => {
    // A power belongs to the text before it; a number that opens the text may be a note's own marker.
    const raised = text.trim() && 'tagName' in child && child.tagName === 'sup' && !isFootnoteSuperscript(child) ? raiseNumber(child) : null;
    return raised ? `${text}${raised}` : `${text} ${getNodeText(child)}`;
  }, ''));
}

export function normalizeWhitespace(text: string) {
  return text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeFootnoteLabel(text: string) {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }
  const bracketMatch = trimmed.match(/^\[(.+)\]$/);
  const candidate = (bracketMatch?.[1] ?? trimmed).trim();
  if (!/^\d+$/.test(candidate)) {
    return null;
  }
  return candidate;
}
