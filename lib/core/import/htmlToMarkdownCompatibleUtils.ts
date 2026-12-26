import type { DefaultTreeAdapterTypes } from 'parse5';

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;
const UNSAFE_MARKDOWN_URL_PROTOCOLS = new Set(['file:', 'javascript:', 'vbscript:']);

export function sanitizeMarkdownUrl(value: string | null) {
  const trimmedValue = value?.trim();
  if (!trimmedValue) {
    return null;
  }
  try {
    const parsedUrl = new URL(trimmedValue);
    return UNSAFE_MARKDOWN_URL_PROTOCOLS.has(parsedUrl.protocol) ? null : trimmedValue;
  } catch {
    return trimmedValue;
  }
}

/** Elements a browser starts on a line of their own. */
export const BLOCK_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'center',
  'dd',
  'details',
  'dialog',
  'dir',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'legend',
  'li',
  'main',
  'menu',
  'nav',
  'ol',
  'p',
  'pre',
  'search',
  'section',
  'summary',
  'table',
  'ul'
]);
export const CONTENT_STRIP_TAGS = new Set(['noscript', 'script', 'style', 'template']);

/** Hidden copies (such as the visual half of rendered formulas) and inactive markup are not body text. */
function isHiddenElement(node: HtmlElement) {
  // A dialog without `open` is never shown.
  if (node.tagName === 'dialog' && !node.attrs.some((attribute) => attribute.name === 'open')) return true;
  return node.attrs.some((attribute) => attribute.name === 'hidden'
    || (attribute.name === 'aria-hidden' && attribute.value.trim().toLowerCase() === 'true'));
}

/** Removes hidden and inactive elements in place; navigation too when a whole page is imported. */
export function pruneNonContentNodes(nodes: HtmlNode[], dropNavigation: boolean): HtmlNode[] {
  return nodes.filter((node) => {
    if (!('tagName' in node)) return true;
    if (CONTENT_STRIP_TAGS.has(node.tagName) || isHiddenElement(node) || (dropNavigation && node.tagName === 'nav')) return false;
    node.childNodes = pruneNonContentNodes(node.childNodes, dropNavigation) as typeof node.childNodes;
    return true;
  });
}
export const EMBEDDED_TAGS = new Set(['audio', 'embed', 'iframe', 'object', 'video']);

export function buildImageMarkdown(node: HtmlElement) {
  const value = getAttribute(node, 'src');
  // Folded Base64 would otherwise break the Markdown image apart.
  const src = sanitizeMarkdownUrl(/^\s*data:/i.test(value ?? '') ? value!.replace(/\s+/g, '') : value);
  const alt = normalizeInline(getAttribute(node, 'alt') ?? '');
  if (!src) return alt;
  return `![${alt}](${src})`;
}

export function buildEmbedPlaceholder(node: HtmlElement) {
  const source = getAttribute(node, 'src') ?? getAttribute(node, 'data') ?? getAttribute(node, 'href');
  return source ? `[Embedded ${node.tagName}: ${source}]` : `[Embedded ${node.tagName}]`;
}

export function wrapCode(content: string) {
  if (!content) return '';
  const marker = content.includes('`') ? '``' : '`';
  return `${marker}${content}${marker}`;
}

export function normalizeTextNode(text: string) {
  return text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
}

export function normalizeInline(text: string) {
  return text.replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function normalizeMarkdown(text: string) {
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

export function indentLines(text: string, prefix: string) {
  return text
    .split('\n')
    .map((line) => `${prefix}${line}`)
    .join('\n');
}

export function prefixLines(text: string, prefix: string) {
  return text
    .split('\n')
    .map((line) => (line ? `${prefix}${line}` : prefix.trimEnd()))
    .join('\n');
}

export function getAttribute(node: HtmlElement, name: string) {
  return node.attrs.find((attribute) => attribute.name === name)?.value ?? null;
}

export function findElement(nodes: HtmlNode[], tagName: string) {
  return nodes.find((node): node is HtmlElement => 'tagName' in node && node.tagName === tagName) ?? null;
}

export function findElements(nodes: HtmlNode[], tagNames: string[]) {
  return nodes.filter((node): node is HtmlElement => 'tagName' in node && tagNames.includes(node.tagName));
}

export function isBlockNode(node: HtmlNode) {
  return 'tagName' in node && BLOCK_TAGS.has(node.tagName);
}

/** The innermost blocks under a node that hold text or media, each of which reads as a paragraph of its own. */
export function findContentBlocks(node: HtmlElement): HtmlElement[] {
  return node.childNodes.flatMap((child) => {
    if (!('tagName' in child)) return [];
    const inner = findContentBlocks(child);
    if (inner.length > 0) return inner;
    return isBlockNode(child) && hasContent(child) ? [child] : [];
  });
}

/** The outermost images and embedded content under a node, which its plain text leaves out. */
export function findMediaElements(node: HtmlElement): HtmlElement[] {
  return node.childNodes.flatMap((child) => {
    if (!('tagName' in child)) return [];
    return isMediaElement(child) ? [child] : findMediaElements(child);
  });
}

function isMediaElement(node: HtmlElement) {
  return node.tagName === 'img' || EMBEDDED_TAGS.has(node.tagName);
}

function hasContent(node: HtmlNode): boolean {
  if ('value' in node && node.nodeName === '#text') return Boolean(node.value.trim());
  return 'tagName' in node && (isMediaElement(node) || node.childNodes.some(hasContent));
}
