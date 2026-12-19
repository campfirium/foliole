import { Readability } from '@mozilla/readability';

import { countFeedWords, feedHtmlToMarkdown, feedHtmlToPlainText } from '../../lib/core/feed/sanitizeFeedHtml.js';
import { isLatexmlPaper, looksLikeBlockedPage, missingArticleKind, readRuleArticle } from '../../lib/core/import/webPageArticle.js';
import type { WebPageRule } from '../../lib/core/import/webPageRule.js';
import { parseWebPage } from '../import/webPageExtract.js';

/** One article body is capped like any feed post. */
export const FEED_ARTICLE_MAX_BYTES = 512 * 1024;
/** Fewer words than this is navigation or a caption, not an article. */
const FEED_ARTICLE_MIN_WORDS = 20;

export interface FeedArticleInput {
  bytes: Uint8Array;
  contentType: string | null;
  /** The custom rule covering `url`. */
  rule?: WebPageRule | null;
  url: string;
}

export type FeedArticleResult =
  | {
    content: string;
    kind: 'article';
    /** Whether the custom rule gave the body, or found nothing so the automatic detection did. Absent without a rule. */
    rule?: 'applied' | 'missed';
    wordCount: number;
  }
  /** A bot check, login wall or access-denied page instead of the article. */
  | { kind: 'blocked' }
  | { kind: 'no-article' }
  | { kind: 'too-large' };

/**
 * Pulls the readable article out of a web page and turns it into the same
 * sanitized Markdown feed posts use. A custom rule replaces the automatic
 * detection and gives way to it when it finds nothing. Runs off the main thread.
 */
export function extractFeedArticle(input: FeedArticleInput): FeedArticleResult {
  const document = parseWebPage(input);
  const pageTitle = document.title ?? '';
  const pageText = document.body?.textContent ?? '';
  const rule = input.rule && !isLatexmlPaper(document) ? input.rule : null;
  const selected = rule ? readRuleArticle(document, input.url, rule, pageTitle, pageText) : null;
  if (selected) return selected.kind === 'article' ? toFeedArticle(selected.html, input.url, selected.wordCount, 'applied') : { kind: 'blocked' };
  // Readability edits the document it reads; the block check above reads it first.
  const article = new Readability(document, { keepClasses: false }).parse();
  if (!article?.content) return { kind: missingArticleKind(input.url, pageTitle, pageText) };
  const text = feedHtmlToPlainText(article.content, input.url);
  const wordCount = countFeedWords(text);
  if (wordCount < 80 && looksLikeBlockedPage(pageTitle, pageText)) return { kind: 'blocked' };
  if (wordCount < FEED_ARTICLE_MIN_WORDS) return { kind: missingArticleKind(input.url, pageTitle, pageText) };
  return toFeedArticle(article.content, input.url, wordCount, rule ? 'missed' : undefined);
}

function toFeedArticle(html: string, url: string, wordCount: number, rule?: 'applied' | 'missed'): FeedArticleResult {
  const content = feedHtmlToMarkdown(html, url);
  if (new TextEncoder().encode(content).byteLength > FEED_ARTICLE_MAX_BYTES) return { kind: 'too-large' };
  return { content, kind: 'article', wordCount, ...(rule ? { rule } : {}) };
}
