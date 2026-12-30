import type { DefaultTreeAdapterTypes } from 'parse5';

import { getAttribute, indentLines } from './htmlToMarkdownCompatibleUtils.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;

const LIST_TAGS = new Set(['dir', 'menu', 'ol', 'ul']);
const LIST_MARKER_START = /^(?:[-*+]|\d+[.)])(?: |$)/;

export function isListElement(node: HtmlNode): boolean {
  return 'tagName' in node && LIST_TAGS.has(node.tagName);
}

function holdsItem(node: HtmlNode): boolean {
  return 'childNodes' in node && node.childNodes.some((child) => child.nodeName === 'li' || (!isListElement(child) && holdsItem(child)));
}

/**
 * The contents of each item. Pages also put a sublist beside the item it belongs to instead of inside it,
 * wrap items in other elements, or leave text between them; none of that may be lost.
 */
function collectItems(nodes: HtmlNode[], items: HtmlNode[][] = []) {
  let loose: HtmlNode[] | null = null;
  for (const node of nodes) {
    if (node.nodeName === '#comment' || (node.nodeName === '#text' && 'value' in node && !node.value.trim())) continue;
    if (!isListElement(node) && node.nodeName !== 'li' && !holdsItem(node)) {
      if (!loose) items.push(loose = []);
      loose.push(node);
      continue;
    }
    loose = null;
    if (node.nodeName === 'li' && 'childNodes' in node) items.push([...node.childNodes]);
    else if (!isListElement(node) && 'childNodes' in node) collectItems(node.childNodes, items);
    else if (items.length > 0) items.at(-1)!.push(node);
    else items.push([node]);
  }
  return items;
}

function firstNumber(list: HtmlElement) {
  const start = Number(getAttribute(list, 'start') ?? 1);
  return Number.isSafeInteger(start) && start >= 0 && start < 1e9 ? start : 1;
}

function holdsSeveralParagraphs(blocks: string[]) {
  const ownBlocks = blocks.filter((block) => !LIST_MARKER_START.test(block));
  return ownBlocks.length > 1 || ownBlocks.some((block) => block.includes('\n\n'));
}

/** With `compact`, items follow each other directly, as they do on the page, unless one needs blank lines itself. */
export function renderList(list: HtmlElement, renderBlocks: (nodes: HtmlNode[]) => string[], compact = false) {
  const first = firstNumber(list);
  const items = collectItems(list.childNodes).map(renderBlocks);
  const rendered = items.map((blocks, index) => renderListItem(blocks, list.tagName === 'ol' ? `${first + index}. ` : '- '));
  return compact && rendered.length > 0 && !items.some(holdsSeveralParagraphs) ? [rendered.join('\n')] : rendered;
}

export function renderListItem(blocks: string[], prefix: string) {
  const continuation = ' '.repeat(prefix.length);
  const [firstBlock, ...restBlocks] = blocks;
  if (firstBlock === undefined) return prefix.trimEnd();
  // Paragraphs inside one item need a blank line or they merge into a single paragraph; a sublist follows directly.
  return restBlocks.reduce(
    (markdown, block) => `${markdown}${LIST_MARKER_START.test(block) ? '\n' : '\n\n'}${indentLines(block, continuation)}`,
    `${prefix}${indentLines(firstBlock, continuation).slice(prefix.length)}`
  );
}
