import { parse, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';

import { renderEquationLayoutTable } from './htmlToMarkdownCompatibleEquationTables.js';
import {
  collectHtmlFootnoteDefinitions,
  renderFootnoteDefinitionBlock,
  renderInlineFootnoteReference,
  renderInlineSuperscriptFootnote,
  type HtmlFootnoteDefinitions
} from './htmlToMarkdownCompatibleFootnotes.js';
import { isMathElement, renderMathElement } from './htmlToMarkdownCompatibleMath.js';
import { renderTable } from './htmlToMarkdownCompatibleTables.js';
import {
  buildEmbedPlaceholder,
  buildImageMarkdown,
  CONTENT_STRIP_TAGS,
  EMBEDDED_TAGS,
  findElement,
  getAttribute,
  indentLines,
  isBlockNode,
  normalizeInline,
  normalizeMarkdown,
  normalizeTextNode,
  prefixLines,
  pruneNonContentNodes,
  sanitizeMarkdownUrl,
  wrapCode
} from './htmlToMarkdownCompatibleUtils.js';
import type { PresentationMathConverter } from './presentationMathConverter.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;
type HtmlParentNode = DefaultTreeAdapterTypes.ParentNode;
type HtmlTextNode = DefaultTreeAdapterTypes.TextNode;

export type HtmlConversionWarning = 'embedded_content_replaced' | 'math_degraded' | 'table_degraded';

const HTML_CONVERSION_WARNING_LABELS: Record<HtmlConversionWarning, string> = {
  embedded_content_replaced: 'embedded content',
  math_degraded: 'math formula',
  table_degraded: 'table'
};

export interface HtmlToMarkdownCompatibleResult {
  content: string;
  warnings: HtmlConversionWarning[];
}

export function formatHtmlConversionDegradedReason(warnings: HtmlConversionWarning[]) {
  if (warnings.length === 0) {
    return null;
  }
  const warningLabels = [...new Set(warnings)].map((warning) => HTML_CONVERSION_WARNING_LABELS[warning]);
  return `HTML conversion degraded: ${warningLabels.join(', ')}`;
}

export interface HtmlToMarkdownCompatibleOptions {
  /** Recovers formulas with neither a TeX annotation nor alttext; loaded by the async caller only when needed. */
  mathConverter?: PresentationMathConverter | undefined;
  /** A whole web page imported as a Topic: its site navigation is not body text. Fragments keep `nav`. */
  pageImport?: boolean;
}

/** The converter of the conversion running now; conversion is synchronous, so one call owns it at a time. */
let activeMathConverter: PresentationMathConverter | undefined;

export function convertHtmlToMarkdownCompatible(html: string, options: HtmlToMarkdownCompatibleOptions = {}): HtmlToMarkdownCompatibleResult {
  const warnings = new Set<HtmlConversionWarning>();
  const root = selectRootNodes(html.replace(/\r\n?/g, '\n'));
  const rootNodes = pruneNonContentNodes(root.nodes, Boolean(options.pageImport) && root.wholeDocument);
  const footnoteDefinitions = collectHtmlFootnoteDefinitions(rootNodes);
  const previousConverter = activeMathConverter;
  activeMathConverter = options.mathConverter;
  try {
    const content = normalizeMarkdown(renderBlockNodes(rootNodes, warnings, footnoteDefinitions).join('\n\n'));
    return { content, warnings: [...warnings] };
  } finally {
    activeMathConverter = previousConverter;
  }
}

function selectRootNodes(html: string) {
  if (/<(?:!doctype|html|body)\b/i.test(html)) {
    const document = parse(html);
    const htmlElement = findElement(document.childNodes, 'html');
    const bodyElement = htmlElement ? findElement(htmlElement.childNodes, 'body') : null;
    return { nodes: bodyElement?.childNodes ?? document.childNodes, wholeDocument: true };
  }
  return { nodes: parseFragment(html).childNodes, wholeDocument: false };
}

function renderBlockNodes(nodes: HtmlNode[], warnings: Set<HtmlConversionWarning>, footnoteDefinitions: HtmlFootnoteDefinitions) {
  const blocks: string[] = [];
  let inlineNodes: HtmlNode[] = [];
  const flushInline = () => {
    const inline = normalizeInline(renderInlineNodes(inlineNodes, warnings, footnoteDefinitions));
    if (inline) blocks.push(inline);
    inlineNodes = [];
  };
  for (const node of nodes) {
    if (isBlockNode(node)) {
      flushInline();
      blocks.push(...renderBlockNode(node, warnings, footnoteDefinitions));
      continue;
    }
    inlineNodes.push(node);
  }
  flushInline();
  return blocks.filter(Boolean);
}

function renderBlockNode(node: HtmlNode, warnings: Set<HtmlConversionWarning>, footnoteDefinitions: HtmlFootnoteDefinitions): string[] {
  if (isTextNode(node)) {
    const text = normalizeInline(node.value);
    return text ? [text] : [];
  }
  if (!('tagName' in node)) {
    return [];
  }
  if (CONTENT_STRIP_TAGS.has(node.tagName)) {
    return [];
  }
  if (EMBEDDED_TAGS.has(node.tagName)) {
    warnings.add('embedded_content_replaced');
    return [buildEmbedPlaceholder(node)];
  }
  if (node.tagName === 'hr') return ['---'];
  if (node.tagName === 'pre') return [renderCodeFence(node)];
  if (node.tagName === 'blockquote') return [prefixLines(joinBlocks(node.childNodes, warnings, footnoteDefinitions), '> ')];
  if (node.tagName === 'table') return renderEquationLayoutTable(node, activeMathConverter) ?? [renderTable(node, warnings, footnoteDefinitions, renderInlineNodes)];
  if (node.tagName === 'ul' || node.tagName === 'ol') return renderList(node, warnings, footnoteDefinitions);
  const footnoteDefinition = renderFootnoteDefinitionBlock(node);
  if (footnoteDefinition) return [footnoteDefinition.markdown, ...renderBlockNodes(footnoteDefinition.media, warnings, footnoteDefinitions)];
  if (/^h[1-6]$/.test(node.tagName)) {
    const level = Number.parseInt(node.tagName.slice(1), 10);
    const heading = normalizeInline(renderInlineNodes(node.childNodes, warnings, footnoteDefinitions));
    return heading ? [`${'#'.repeat(level)} ${heading}`] : [];
  }
  if (node.tagName === 'p') {
    const paragraph = normalizeInline(renderInlineNodes(node.childNodes, warnings, footnoteDefinitions));
    return paragraph ? [paragraph] : [];
  }
  return renderBlockNodes(node.childNodes, warnings, footnoteDefinitions);
}

function renderList(list: HtmlElement, warnings: Set<HtmlConversionWarning>, footnoteDefinitions: HtmlFootnoteDefinitions) {
  const items = list.childNodes.filter((node): node is HtmlElement => 'tagName' in node && node.tagName === 'li');
  return items.map((item, index) => renderListItem(item, list.tagName === 'ol', index, warnings, footnoteDefinitions)).filter(Boolean);
}

function renderListItem(
  item: HtmlElement,
  ordered: boolean,
  index: number,
  warnings: Set<HtmlConversionWarning>,
  footnoteDefinitions: HtmlFootnoteDefinitions
) {
  const prefix = ordered ? `${index + 1}. ` : '- ';
  const blocks = renderBlockNodes(item.childNodes, warnings, footnoteDefinitions);
  if (blocks.length === 0) return prefix.trimEnd();
  const continuation = ' '.repeat(prefix.length);
  const [firstBlock, ...restBlocks] = blocks;
  // Paragraphs inside one item need a blank line or they merge into a single paragraph; a sublist follows directly.
  return restBlocks.reduce(
    (markdown, block) => `${markdown}${LIST_MARKER_START.test(block) ? '\n' : '\n\n'}${indentLines(block, continuation)}`,
    `${prefix}${firstBlock}`
  );
}

const LIST_MARKER_START = /^(?:[-*+]|\d+[.)])(?: |$)/;

function renderInlineNodes(nodes: HtmlNode[], warnings: Set<HtmlConversionWarning>, footnoteDefinitions: HtmlFootnoteDefinitions) {
  return nodes.map((node) => renderInlineNode(node, warnings, footnoteDefinitions)).join('');
}

function renderInlineNode(node: HtmlNode, warnings: Set<HtmlConversionWarning>, footnoteDefinitions: HtmlFootnoteDefinitions): string {
  if (isTextNode(node)) {
    return normalizeTextNode(node.value);
  }
  if (!('tagName' in node) || CONTENT_STRIP_TAGS.has(node.tagName)) {
    return '';
  }
  if (node.tagName === 'br') return '  \n';
  if (node.tagName === 'code') return wrapCode(normalizeInline(getTextContent(node, true)));
  if (node.tagName === 'img') return buildImageMarkdown(node);
  if (isMathElement(node)) {
    const math = renderMathElement(node, activeMathConverter);
    if (math.degraded) warnings.add('math_degraded');
    return math.markdown;
  }
  if (EMBEDDED_TAGS.has(node.tagName)) {
    warnings.add('embedded_content_replaced');
    return buildEmbedPlaceholder(node);
  }

  const inline = renderInlineNodes(node.childNodes, warnings, footnoteDefinitions);
  if (node.tagName === 'sup') {
    if (/^\^\[[^\]\n]+\](?:\{.*\})?$/.test(inline)) {
      return inline;
    }
    const superscriptFootnote = renderInlineSuperscriptFootnote(node);
    if (superscriptFootnote) return superscriptFootnote;
    if (inline) {
      return inline;
    }
  }
  if (node.tagName === 'a') {
    const footnoteReference = renderInlineFootnoteReference(node, footnoteDefinitions);
    if (footnoteReference) return footnoteReference;
    const href = sanitizeMarkdownUrl(getAttribute(node, 'href'));
    const label = normalizeInline(inline);
    if (!href) return label;
    if (isHeadingPermalink(node, label, href)) return '';
    return `[${label || href}](${href})`;
  }
  const superscriptFootnote = renderInlineSuperscriptFootnote(node);
  if (superscriptFootnote) return superscriptFootnote;
  return applyInlineFormatting(node, inline);
}

const HEADING_TAG_PATTERN = /^h[1-6]$/;
const PERMALINK_CLASS_PATTERN = /(?:^|\s)(?:anchor|anchor-link|headerlink|heading-anchor|permalink)(?:\s|$)/i;

function isHeadingElement(node: unknown) {
  return Boolean(node && typeof node === 'object' && 'tagName' in node && HEADING_TAG_PATTERN.test(String(node.tagName)));
}

function isInsideHeading(node: HtmlElement) {
  for (let parent = node.parentNode; parent; parent = 'parentNode' in parent ? parent.parentNode : null) {
    if (isHeadingElement(parent)) return true;
  }
  return false;
}

/** GitHub places the anchor right after the heading, both inside a wrapper, rather than inside it. */
function followsHeading(node: HtmlElement) {
  const siblings = node.parentNode?.childNodes ?? [];
  for (let index = siblings.indexOf(node) - 1; index >= 0; index -= 1) {
    const sibling = siblings[index];
    if (sibling && 'value' in sibling && sibling.nodeName === '#text' && !sibling.value.trim()) continue;
    return isHeadingElement(sibling);
  }
  return false;
}

/**
 * A heading's own anchor link, such as GitHub's link icon or Sphinx's pilcrow, is a page control, not content:
 * written out it would leave the bare page address as text. Like Defuddle, it is one that carries no text or
 * only a mark, points at a fragment, and sits in or right after a heading or is marked as a permalink.
 */
function isHeadingPermalink(node: HtmlElement, label: string, href: string) {
  if (!href.includes('#') || (label !== '' && !/^[¶§#🔗]$/u.test(label))) return false;
  const marked = PERMALINK_CLASS_PATTERN.test(getAttribute(node, 'class') ?? '')
    || /permalink/i.test(`${getAttribute(node, 'aria-label') ?? ''} ${getAttribute(node, 'title') ?? ''}`);
  return marked || isInsideHeading(node) || followsHeading(node);
}

function renderCodeFence(node: HtmlElement) {
  const code = getTextContent(node, true).replace(/^\n+|\n+$/g, '');
  return ['```', code, '```'].join('\n');
}

function applyInlineFormatting(node: HtmlElement, content: string) {
  const text = content || normalizeInline(getTextContent(node));
  if (!text) return '';
  const style = (getAttribute(node, 'style') ?? '').toLowerCase();
  const formats = [
    node.tagName === 'strong' || node.tagName === 'b' || /font-weight\s*:\s*(bold|[6-9]00)/.test(style) ? '**' : '',
    node.tagName === 'em' || node.tagName === 'i' || /font-style\s*:\s*italic/.test(style) ? '*' : '',
    ['del', 's', 'strike'].includes(node.tagName) || /line-through/.test(style) ? '~~' : ''
  ].filter(Boolean);
  return formats.reduce((wrapped, marker) => `${marker}${wrapped}${marker}`, text);
}

function getTextContent(node: HtmlParentNode | HtmlNode, preserveWhitespace = false): string {
  if (isTextNode(node)) {
    return preserveWhitespace ? node.value : normalizeTextNode(node.value);
  }
  if (!('childNodes' in node) || CONTENT_STRIP_TAGS.has(node.nodeName)) {
    return '';
  }
  return node.childNodes.map((child) => getTextContent(child, preserveWhitespace)).join('');
}

function joinBlocks(nodes: HtmlNode[], warnings: Set<HtmlConversionWarning>, footnoteDefinitions: HtmlFootnoteDefinitions) {
  return renderBlockNodes(nodes, warnings, footnoteDefinitions).join('\n\n');
}

function isTextNode(node: HtmlParentNode | HtmlNode): node is HtmlTextNode {
  return node.nodeName === '#text';
}
