import { Readability } from '@mozilla/readability';

import { decodeFeedBytes } from '../feed/normalizeFeedItem.js';
import { countFeedWords, feedHtmlToPlainText, sanitizeFeedHtml } from '../feed/sanitizeFeedHtml.js';

import { readConversationPage } from './conversationPage.js';
import { isPageFooter, readPageFooterText, webPageArticleTitle } from './webPageArticleChecks.js';
import type { WebPageRule } from './webPageRule.js';
import { readWebPageRuleContent } from './webPageRuleArticle.js';
import { readUndeclaredWesternPage } from './westernPageText.js';

/** Fewer words than this is navigation or a caption, not an article. */
export const WEB_ARTICLE_MIN_WORDS = 20;

export type WebPageArticleResult =
  /** Sanitized article HTML whose links and images are absolute. */
  | {
    html: string;
    kind: 'article';
    /** True when a custom rule covers the page but found nothing on it, so the automatic detection was used. */
    ruleMissed?: true;
    /** True for an AI conversation whose page loaded only its later messages. */
    startsLate?: true;
    title: string;
    /** True when the HTML already opens with the document's own title heading. */
    titleInHtml: boolean;
    wordCount: number;
  }
  /** A bot check, login wall or access-denied page instead of the article. */
  | { kind: 'blocked' }
  | { kind: 'no-article' };

/** Titles and phrases of the common bot-check and access-denied pages. */
const BLOCK_PAGE_PATTERNS = [
  /just a moment\.{0,3}/i,
  /attention required/i,
  /access denied/i,
  /verify (that )?you are (a )?human/i,
  /are you a robot/i,
  /checking your browser/i,
  /enable javascript and cookies to continue/i,
  /captcha/i,
  /(?:do not|don['’]t) have permission to (?:access|view)/i,
  /请完成安全验证|人机验证|访问被拒绝|(?:没有|无)[^。\n]{0,12}(?:查看|访问|阅读)权限/
];

export function looksLikeBlockedPage(title: string, text: string) {
  const sample = `${title}\n${text.slice(0, 2000)}`;
  return BLOCK_PAGE_PATTERNS.some((pattern) => pattern.test(sample));
}

const SIGN_IN_HOST_LABELS = new Set(['auth', 'login', 'passport', 'signin', 'sso']);
const SIGN_IN_PATH_SEGMENT = /^(?:captcha|log[-_]?in|passport|sign[-_]?in|sso|unhuman)(?:\.\w+)?$/i;

/** The address a site sends visitors to so they sign in or prove they are human. */
function isSignInAddress(url: string) {
  const { hostname, pathname } = new URL(url);
  return hostname.split('.').slice(0, -1).some((label) => SIGN_IN_HOST_LABELS.has(label)) ||
    pathname.split('/').some((segment) => SIGN_IN_PATH_SEGMENT.test(segment));
}

/**
 * Why a page gave no article. Its final address counts only here: a page with readable text is imported
 * wherever it is, while a sign-in page is often an empty shell that says nothing about itself.
 */
export function missingArticleKind(url: string, title: string, text: string) {
  return looksLikeBlockedPage(title, text) || isSignInAddress(url) ? 'blocked' as const : 'no-article' as const;
}

function charsetFromMeta(bytes: Uint8Array) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const match = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head);
  return match?.[1] ?? null;
}

function decodeDeclaredOrDetected(bytes: Uint8Array, contentType: string | null) {
  if (/charset\s*=/i.test(contentType ?? '')) return decodeFeedBytes(bytes, contentType);
  const meta = charsetFromMeta(bytes);
  return decodeFeedBytes(bytes, meta ? `text/html; charset=${meta}` : contentType);
}

/** HTTP charset first, then the page's own `<meta charset>`, then detection, then a careful Western reading. */
export function decodeWebPageBytes(bytes: Uint8Array, contentType: string | null) {
  try {
    return decodeDeclaredOrDetected(bytes, contentType);
  } catch (error) {
    const western = readUndeclaredWesternPage(bytes);
    if (western === null) throw error;
    return western;
  }
}

const IMAGE_OBJECT_DATA = /\.(?:svg|png|jpe?g|gif|webp)(?:[?#].*)?$/i;

/**
 * LaTeXML papers (arXiv's web versions) place figures as `<object type="image/svg+xml" data=…>`; every
 * other `<object>` is dropped as active content, so these become plain images first.
 */
function promoteImageObjects(document: Document) {
  for (const object of Array.from(document.querySelectorAll('object[data]'))) {
    const data = object.getAttribute('data') ?? '';
    const type = (object.getAttribute('type') ?? '').toLowerCase();
    if (!type.startsWith('image/') && !(type === '' && IMAGE_OBJECT_DATA.test(data))) continue;
    const image = document.createElement('img');
    image.setAttribute('src', data);
    image.setAttribute('alt', object.getAttribute('alt') ?? object.textContent?.trim() ?? '');
    object.replaceWith(image);
  }
}

/**
 * A LaTeXML paper keeps its whole text in `article.ltx_document`. Readability would drop its equation
 * tables, theorem blocks and classes, which the HTML import reads to keep formulas as TeX.
 */
function readLatexmlPaper(document: Document, url: string, pageTitle: string): WebPageArticleResult | null {
  const paper = document.querySelector('article.ltx_document');
  if (!paper) return null;
  for (const decoration of Array.from(paper.querySelectorAll('.ltx_pagination, .ltx_page_navbar'))) decoration.remove();
  const html = sanitizeFeedHtml(paper.outerHTML, url);
  const wordCount = countFeedWords(feedHtmlToPlainText(html, url));
  if (wordCount < WEB_ARTICLE_MIN_WORDS) return { kind: 'no-article' };
  const heading = paper.querySelector('.ltx_title_document')?.textContent?.replace(/\s+/g, ' ').trim();
  const title = heading || pageTitle.trim() || new URL(url).hostname;
  return { html, kind: 'article', title, titleInHtml: Boolean(heading), wordCount };
}

/** A LaTeXML paper is read its own way, whatever the custom rules say. */
export function isLatexmlPaper(document: Document) {
  return document.querySelector('article.ltx_document') !== null;
}

/** The article a custom rule selects; null when the rule finds no text or image on this page. */
export function readRuleArticle(document: Document, url: string, rule: WebPageRule, pageTitle: string, pageText: string):
  WebPageArticleResult | null {
  promoteImageObjects(document);
  const content = readWebPageRuleContent(document, rule);
  if (!content) return null;
  const html = sanitizeFeedHtml(content.html, url);
  const text = feedHtmlToPlainText(html, url);
  const wordCount = countFeedWords(text);
  if (wordCount < 80 && looksLikeBlockedPage(pageTitle, pageText)) return { kind: 'blocked' };
  if (wordCount === 0 && !/<img\b/i.test(html)) return null;
  const title = webPageArticleTitle(content.title || pageTitle, text, url);
  return { html, kind: 'article', title, titleInHtml: false, wordCount };
}

/**
 * Finds the readable article of a parsed web page. A custom rule replaces the automatic detection; one that
 * finds nothing gives way to it. Readability edits the document, so the page's
 * own title and text are read first for the block check. Any DOM works: linkedom on the desktop,
 * the WebView's own `DOMParser` on phones.
 */
export function extractWebPageArticle(
  document: Document,
  url: string,
  options: {
    /** An arXiv web version: a page that is not a LaTeXML paper is the "no web version yet" notice. */
    paperOnly?: boolean;
    /** The custom rule covering this address. */
    rule?: WebPageRule | null;
  } = {}
): WebPageArticleResult {
  const pageTitle = document.title ?? '';
  const pageText = document.body?.textContent ?? '';
  promoteImageObjects(document);
  const paper = readLatexmlPaper(document, url, pageTitle);
  if (paper) return paper;
  if (options.paperOnly) return { kind: 'no-article' };
  if (options.rule) {
    const selected = readRuleArticle(document, url, options.rule, pageTitle, pageText);
    if (selected) return selected;
  }
  const detected = readConversation(document, url, pageTitle) ?? detectArticle(document, url, pageTitle, pageText);
  return options.rule && detected.kind === 'article' ? { ...detected, ruleMissed: true } : detected;
}

/** An AI conversation, with every message the page holds. */
function readConversation(document: Document, url: string, pageTitle: string): WebPageArticleResult | null {
  const conversation = readConversationPage(document, url);
  if (!conversation) return null;
  const html = sanitizeFeedHtml(conversation.html, url);
  const text = feedHtmlToPlainText(html, url);
  return { html, kind: 'article', title: conversation.title || webPageArticleTitle(pageTitle, text, url), titleInHtml: false, wordCount: countFeedWords(text), ...(conversation.startsLate ? { startsLate: true as const } : {}) };
}

function detectArticle(document: Document, url: string, pageTitle: string, pageText: string): WebPageArticleResult {
  const footerText = readPageFooterText(document);
  const article = new Readability(document, { keepClasses: false }).parse();
  if (!article?.content) return { kind: missingArticleKind(url, pageTitle, pageText) };
  const html = sanitizeFeedHtml(article.content, url);
  const text = feedHtmlToPlainText(html, url);
  const wordCount = countFeedWords(text);
  if (wordCount < 80 && looksLikeBlockedPage(pageTitle, pageText)) return { kind: 'blocked' };
  if (wordCount < WEB_ARTICLE_MIN_WORDS || isPageFooter(html, footerText)) return { kind: missingArticleKind(url, pageTitle, pageText) };
  const title = webPageArticleTitle((article.title ?? '').trim() || pageTitle, text, url);
  return { html, kind: 'article', title, titleInHtml: false, wordCount };
}
