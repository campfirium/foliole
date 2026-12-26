import type { DefaultTreeAdapterTypes } from 'parse5';

import { isMathElement } from './htmlToMarkdownCompatibleMath.js';
import { EMBEDDED_TAGS, getAttribute, isBlockNode } from './htmlToMarkdownCompatibleUtils.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlChild = DefaultTreeAdapterTypes.ChildNode;
type HtmlElement = DefaultTreeAdapterTypes.Element;

/** Inline elements whose meaning has to follow their text into the blocks they wrap. */
const MEANINGFUL_INLINE_TAGS = new Set(['a', 'b', 'del', 'em', 'i', 's', 'strike', 'strong']);
/** Blocks that take no inline formatting from outside. */
const UNFORMATTED_BLOCK_TAGS = new Set(['hr', 'pre', 'table']);
/** Parts of a table, which are neither inline nor a paragraph of their own. */
const TABLE_PART_TAGS = new Set(['caption', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr']);
const BLOCK_STYLE = /(?:^|;)\s*display\s*:\s*(?:block|flex|grid)\b/i;

function isElement(node: HtmlNode): node is HtmlElement {
  return 'tagName' in node;
}

function isBlank(node: HtmlNode) {
  return node.nodeName === '#comment' || (node.nodeName === '#text' && 'value' in node && !node.value.trim());
}

function adopt(parent: HtmlElement, children: HtmlChild[]) {
  parent.childNodes = children;
  for (const child of children) child.parentNode = parent;
}

function wrapRun(run: HtmlChild[], wrapper: HtmlElement): HtmlChild[] {
  if (run.every(isBlank)) return run;
  const copy: HtmlElement = { ...wrapper, childNodes: [] };
  adopt(copy, run);
  return [copy];
}

/** Moves an inline wrapper from around blocks to around the text inside each of them. */
function pushIntoBlocks(nodes: HtmlChild[], wrapper: HtmlElement): HtmlChild[] {
  const result: HtmlChild[] = [];
  let run: HtmlChild[] = [];
  for (const node of nodes) {
    if (!isElement(node) || !isBlockNode(node)) {
      run.push(node);
      continue;
    }
    result.push(...wrapRun(run, wrapper), node);
    run = [];
    if (!UNFORMATTED_BLOCK_TAGS.has(node.tagName)) adopt(node, pushIntoBlocks(node.childNodes, wrapper));
  }
  return [...result, ...wrapRun(run, wrapper)];
}

function carriesMeaning(node: HtmlElement) {
  if (node.tagName === 'a') return Boolean(getAttribute(node, 'href'));
  return MEANINGFUL_INLINE_TAGS.has(node.tagName) || /font-(?:weight|style)|line-through/i.test(getAttribute(node, 'style') ?? '');
}

function liftNode(node: HtmlChild): HtmlChild[] {
  if (!isElement(node) || node.tagName === 'pre' || EMBEDDED_TAGS.has(node.tagName) || isMathElement(node)) return [node];
  adopt(node, node.childNodes.flatMap(liftNode));
  if (isBlockNode(node) || TABLE_PART_TAGS.has(node.tagName)) return [node];
  if (!node.childNodes.some(isBlockNode)) {
    return BLOCK_STYLE.test(getAttribute(node, 'style') ?? '') && node.tagName !== 'img' ? [asBlock(node)] : [node];
  }
  if (node.tagName === 'code') {
    // One block per line without a `pre` around them is still a code block.
    return node.childNodes.some((child) => isElement(child) && child.tagName === 'pre')
      ? node.childNodes : [{ ...node, nodeName: 'pre', tagName: 'pre' }];
  }
  return carriesMeaning(node) ? pushIntoBlocks(node.childNodes, node) : node.childNodes;
}

function asBlock(node: HtmlElement): HtmlElement {
  const block: HtmlElement = { ...node, attrs: [], childNodes: [], nodeName: 'div', tagName: 'div' };
  adopt(block, [node]);
  return block;
}

/**
 * Takes blocks out of the inline elements around them, whatever those are called: web pages wrap paragraphs,
 * tables and lists in links, `span`s and elements of their own, and text written inline would run together.
 */
export function liftBlocksOutOfInline(nodes: HtmlNode[]): HtmlNode[] {
  return nodes.flatMap((node) => liftNode(node as HtmlChild));
}
