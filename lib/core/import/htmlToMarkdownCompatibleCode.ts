import type { DefaultTreeAdapterTypes } from 'parse5';

import { CONTENT_STRIP_TAGS, isBlockNode } from './htmlToMarkdownCompatibleUtils.js';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;

function isCodeElement(node: HtmlNode) {
  return 'tagName' in node && node.tagName === 'code';
}

function isCodeLine(node: HtmlNode, siblings: HtmlNode[]) {
  if (!('tagName' in node)) return false;
  // Some editors write every line as a `code` of its own.
  if (isBlockNode(node) || node.tagName === 'tr') return true;
  // Spaces or words between the `code`s mean they are pieces of one line, as in `<code>git</code> <code>clone</code>`.
  const hasInlineText = siblings.some((sibling) => sibling.nodeName === '#text' && (sibling as DefaultTreeAdapterTypes.TextNode).value.replace(/[\r\n]/g, '') !== '');
  return isCodeElement(node) && !hasInlineText && siblings.filter(isCodeElement).length > 1;
}

/** The text of code with its line breaks, whether they are characters, `br`s or one element per line. */
export function readCodeText(node: HtmlNode): string {
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterTypes.TextNode).value;
  if (node.nodeName === 'br') return '\n';
  if (!('childNodes' in node) || CONTENT_STRIP_TAGS.has(node.nodeName)) return '';
  let text = '';
  let lineEnded = true;
  for (const child of node.childNodes) {
    const part = readCodeText(child);
    const line = isCodeLine(child, node.childNodes);
    if ((line || !lineEnded) && part && text && !text.endsWith('\n') && !part.startsWith('\n')) text += '\n';
    text += part;
    if (part) lineEnded = !line;
  }
  return text;
}

export function renderCodeFence(node: HtmlElement) {
  const code = readCodeText(node).replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
  if (!code) return '';
  const longestRun = Math.max(2, ...(code.match(/`{3,}/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longestRun + 1);
  return [fence, code, fence].join('\n');
}
