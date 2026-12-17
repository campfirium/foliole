import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

import { countFeedWords, feedHtmlToMarkdown, feedHtmlToPlainText } from '../../lib/core/feed/sanitizeFeedHtml.js';
import { decodeWebPageBytes, looksLikeBlockedPage } from '../../lib/core/import/webPageArticle.js';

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

/**
 * Pulls the readable article out of a web page and turns it into the same
 * sanitized Markdown feed posts use. Runs off the main thread.
 */
export function extractFeedArticle(input: FeedArticleInput): FeedArticleResult {
  const html = decodeWebPageBytes(input.bytes, input.contentType);
  const { document } = parseHTML(html);
  const pageTitle = document.title ?? '';
  const pageText = document.body?.textContent ?? '';
  // Readability edits the document it reads; the block check above reads it first.
  const article = new Readability(document as unknown as Document, { keepClasses: false }).parse();
  if (!article?.content) return looksLikeBlockedPage(pageTitle, pageText) ? { kind: 'blocked' } : { kind: 'no-article' };
  const text = feedHtmlToPlainText(article.content, input.url);
  const wordCount = countFeedWords(text);
  if (wordCount < 80 && looksLikeBlockedPage(pageTitle, pageText)) return { kind: 'blocked' };
  if (wordCount < FEED_ARTICLE_MIN_WORDS) return { kind: 'no-article' };
  const content = feedHtmlToMarkdown(article.content, input.url);
  if (new TextEncoder().encode(content).byteLength > FEED_ARTICLE_MAX_BYTES) return { kind: 'too-large' };
  return { content, kind: 'article', wordCount };
}
