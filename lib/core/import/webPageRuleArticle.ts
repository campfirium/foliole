import type { WebPageRule } from './webPageRule.js';

const REMOVED_MARK = 'data-foliole-rule-removed';
const LAZY_SOURCE_ATTRIBUTES = new Set(['data-src', 'data-original', 'data-lazy-src', 'data-actualsrc']);
const IMAGE_FILE = /^\s*\S+\.(?:jpe?g|png|webp|gif|avif)(?:[?#]\S*)?\s*$/i;

export interface WebPageRuleContent {
  html: string;
  /** Empty when neither the rule nor the body names one. */
  title: string;
}

function headingText(element: Element | null | undefined) {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

/** Images that load while scrolling keep their address in another attribute; the sanitizer would drop them. */
function restoreLazyImages(root: Element) {
  for (const image of Array.from(root.querySelectorAll('img'))) {
    const source = image.getAttribute('src')?.trim() ?? '';
    const lazyClass = /lazy/i.test(image.getAttribute('class') ?? '');
    if (source && !/^data:/i.test(source) && !lazyClass) continue;
    const attributes = Array.from(image.attributes).filter(({ name }) => !['alt', 'src', 'srcset'].includes(name));
    const lazy = attributes.find(({ name, value }) => LAZY_SOURCE_ATTRIBUTES.has(name) && value.trim())
      ?? attributes.find(({ value }) => IMAGE_FILE.test(value));
    if (lazy) image.setAttribute('src', lazy.value.trim());
  }
}

/** Without a title of its own, a body with a single top heading is named by it. */
function findTitleElement(document: Document, bodies: Element[], rule: WebPageRule) {
  if (rule.title) {
    const named = Array.from(document.querySelectorAll(rule.title)).find((element) => headingText(element));
    if (named) return named;
  }
  const headings = bodies.flatMap((body) => Array.from(body.querySelectorAll('h1')))
    .filter((heading) => headingText(heading) && !heading.closest(`[${REMOVED_MARK}]`));
  return headings.length === 1 ? headings[0]! : null;
}

/**
 * The body a custom rule selects, or null when the rule finds nothing on this page. The document is left as
 * it was, so the automatic detection can still read it.
 */
export function readWebPageRuleContent(document: Document, rule: WebPageRule): WebPageRuleContent | null {
  const marked: Element[] = [];
  const mark = (element: Element) => {
    element.setAttribute(REMOVED_MARK, '');
    marked.push(element);
  };
  try {
    const matches = Array.from(document.querySelectorAll(rule.content));
    const bodies = matches.filter((element) => !matches.some((other) => other !== element && other.contains(element)));
    if (rule.remove) Array.from(document.querySelectorAll(rule.remove)).forEach(mark);
    const titleElement = findTitleElement(document, bodies, rule);
    const title = headingText(titleElement);
    // The title opens the imported Topic by itself, so it leaves the body.
    if (titleElement && !bodies.includes(titleElement)) mark(titleElement);
    const html = bodies.filter((body) => !body.closest(`[${REMOVED_MARK}]`)).map((body) => {
      const copy = body.cloneNode(true) as Element;
      for (const removed of Array.from(copy.querySelectorAll(`[${REMOVED_MARK}]`))) removed.remove();
      restoreLazyImages(copy);
      return copy.outerHTML;
    }).join('\n');
    return html ? { html, title } : null;
  } catch {
    // A selector this host's engine does not know.
    return null;
  } finally {
    for (const element of marked) element.removeAttribute(REMOVED_MARK);
  }
}
