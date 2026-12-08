import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

import { decodeFeedBytes } from '../../lib/core/feed/normalizeFeedItem.js';
import { countFeedWords, feedHtmlToMarkdown, feedHtmlToPlainText } from '../../lib/core/feed/sanitizeFeedHtml.js';

/** One article body is capped like any feed post. */
export const FEED_ARTICLE_MAX_BYTES = 512 * 1024;
/** Fewer words than this is navigation or a caption, not an article. */
const FEED_ARTICLE_MIN_WORDS = 20;

export interface FeedArticleInput {
  bytes: Uint8Array;
  contentType: string | null;
  url: string;
}

export type FeedArticleResult =
  | { content: string; kind: 'article'; wordCount: number }
  /** A bot check, login wall or access-denied page instead of the article. */
  | { kind: 'blocked' }
  | { kind: 'no-article' }
  | { kind: 'too-large' };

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
  /请完成安全验证|人机验证|访问被拒绝/
];

function charsetFromMeta(bytes: Uint8Array) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const match = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head);
  return match?.[1] ?? null;
}

/** HTTP charset first, then the page's own `<meta charset>`, then detection. */
function decodePage(input: FeedArticleInput) {
  if (/charset\s*=/i.test(input.contentType ?? '')) return decodeFeedBytes(input.bytes, input.contentType);
  const meta = charsetFromMeta(input.bytes);
  return decodeFeedBytes(input.bytes, meta ? `text/html; charset=${meta}` : input.contentType);
}

function looksBlocked(title: string, text: string) {
  const sample = `${title}\n${text.slice(0, 2000)}`;
  return BLOCK_PAGE_PATTERNS.some((pattern) => pattern.test(sample));
}

/**
 * Pulls the readable article out of a web page and turns it into the same
 * sanitized Markdown feed posts use. Runs off the main thread.
 */
export function extractFeedArticle(input: FeedArticleInput): FeedArticleResult {
  const html = decodePage(input);
  const { document } = parseHTML(html);
  const pageTitle = document.title ?? '';
  const pageText = document.body?.textContent ?? '';
  // Readability edits the document it reads; the block check above reads it first.
  const article = new Readability(document as unknown as Document, { keepClasses: false }).parse();
  if (!article?.content) return looksBlocked(pageTitle, pageText) ? { kind: 'blocked' } : { kind: 'no-article' };
  const text = feedHtmlToPlainText(article.content, input.url);
  const wordCount = countFeedWords(text);
  if (wordCount < 80 && looksBlocked(pageTitle, pageText)) return { kind: 'blocked' };
  if (wordCount < FEED_ARTICLE_MIN_WORDS) return { kind: 'no-article' };
  const content = feedHtmlToMarkdown(article.content, input.url);
  if (new TextEncoder().encode(content).byteLength > FEED_ARTICLE_MAX_BYTES) return { kind: 'too-large' };
  return { content, kind: 'article', wordCount };
}
