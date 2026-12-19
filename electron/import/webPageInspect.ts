import { extractWebPageArticle, type WebPageArticleResult } from '../../lib/core/import/webPageArticle.js';

import { parseWebPage, type WebPageExtractInput } from './webPageExtract.js';

/** How many elements each selector of the rule finds on the page; null for one the rule does not have. */
export interface WebPageSelectorCounts {
  content: number;
  remove: number | null;
  title: number | null;
}

export interface WebPageInspection {
  article: WebPageArticleResult;
  /** A LaTeXML paper, which is read its own way whatever the rules say. */
  paper: boolean;
  selectors: WebPageSelectorCounts | null;
}

/** What to read of a page's own HTML. */
export type WebPagePartRequest =
  | { kind: 'find'; text: string }
  | { kind: 'page' }
  | { kind: 'selector'; selector: string };

export type WebPagePart =
  | { kind: 'find'; matchCount: number; matches: { html: string; path: string }[] }
  | { html: string; kind: 'html'; matchCount: number };

export type WebPageInspectJob =
  | { input: WebPageExtractInput; task: 'inspect' }
  | { input: Pick<WebPageExtractInput, 'bytes' | 'contentType'>; part: WebPagePartRequest; task: 'read' };

const FIND_MAX_MATCHES = 10;
const FIND_HTML_CHARS = 600;
const HIDDEN = new Set(['SCRIPT', 'STYLE']);

/** Reads the article the way an import does, and counts what the rule's selectors find. */
export function inspectWebPage(input: WebPageExtractInput): WebPageInspection {
  const document = parseWebPage(input);
  const count = (selector: string) => document.querySelectorAll(selector).length;
  const { rule } = input;
  const selectors = rule ? {
    content: count(rule.content), remove: rule.remove ? count(rule.remove) : null, title: rule.title ? count(rule.title) : null
  } : null;
  const paper = document.querySelector('article.ltx_document') !== null;
  const article = extractWebPageArticle(document, input.url, { paperOnly: input.paperOnly === true, rule: rule ?? null });
  return { article, paper, selectors };
}

function normalizeText(value: string | null | undefined) {
  return (value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The innermost elements whose text holds `needle`, in page order. */
function findInnermost(root: Element, needle: string): Element[] {
  const inner = Array.from(root.children)
    .filter((child) => !HIDDEN.has(child.tagName.toUpperCase()) && normalizeText(child.textContent).includes(needle))
    .flatMap((child) => findInnermost(child, needle));
  return inner.length > 0 ? inner : [root];
}

/** A name a selector can use without escaping. */
function isPlainName(name: string) {
  return /^-?[A-Za-z_][\w-]*$/.test(name);
}

function describeElement(element: Element) {
  const id = element.getAttribute('id') ?? '';
  const classes = (element.getAttribute('class') ?? '').split(/\s+/).filter(isPlainName);
  return `${element.tagName.toLowerCase()}${isPlainName(id) ? `#${id}` : ''}${classes.map((name) => `.${name}`).join('')}`;
}

function selectorPath(element: Element) {
  const path: string[] = [];
  for (let current: Element | null = element; current && current.tagName.toUpperCase() !== 'HTML'; current = current.parentElement) {
    path.unshift(describeElement(current));
  }
  return path.join(' > ');
}

/** Returns part of the page's HTML, with scripts and styles taken out. */
export function readWebPagePart(input: Pick<WebPageExtractInput, 'bytes' | 'contentType'>, part: WebPagePartRequest): WebPagePart {
  const document = parseWebPage(input, true);
  for (const hidden of Array.from(document.querySelectorAll('script, style'))) hidden.remove();
  if (part.kind === 'page') return { html: document.documentElement?.outerHTML ?? '', kind: 'html', matchCount: 1 };
  if (part.kind === 'selector') {
    const matches = Array.from(document.querySelectorAll(part.selector));
    return { html: matches.map((element) => element.outerHTML).join('\n'), kind: 'html', matchCount: matches.length };
  }
  const needle = normalizeText(part.text);
  const root = document.body;
  const matches = root && normalizeText(root.textContent).includes(needle) ? findInnermost(root, needle) : [];
  return {
    kind: 'find',
    matchCount: matches.length,
    matches: matches.slice(0, FIND_MAX_MATCHES)
      .map((element) => ({ html: element.outerHTML.slice(0, FIND_HTML_CHARS), path: selectorPath(element) }))
  };
}

export function runWebPageInspectJob(job: WebPageInspectJob) {
  return job.task === 'inspect' ? inspectWebPage(job.input) : readWebPagePart(job.input, job.part);
}
