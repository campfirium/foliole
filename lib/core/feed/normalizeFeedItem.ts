import { decodeTextFile } from '../import/decodeTextFile.js';

import type { ParsedFeedItem } from './parseFeed.js';
import { countFeedWords, feedHtmlToMarkdown, feedHtmlToPlainText, sanitizeFeedUrl } from './sanitizeFeedHtml.js';

export type FeedContentKind = 'summary' | 'full';

export interface NormalizedFeedItem {
  /** Per-subscription dedup key; only used at ingest on the fetcher. */
  dedupKey: string;
  url: string | null;
  title: string;
  author: string | null;
  /** Category labels; kept so a saved post can carry them as tags. */
  categories?: string[];
  publishedAt: string | null;
  updatedAt: string | null;
  summary: string | null;
  imageUrl: string | null;
  content: string;
  contentKind: FeedContentKind;
  wordCount: number;
}

const SUMMARY_LENGTH = 280;
/** Feeds that only ship a description still count as full text past this size. */
const FULL_TEXT_WORD_THRESHOLD = 300;

/** Normalizes an article link for dedup: scheme, `utm_*`, fragment, trailing `/`. */
export function normalizeFeedLink(link: string) {
  try {
    const url = new URL(link);
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key)) url.searchParams.delete(key);
    }
    url.hash = '';
    const host = url.host.toLowerCase().replace(/^www\./, '');
    const path = url.pathname.replace(/\/+$/, '');
    const query = url.searchParams.toString();
    return `${host}${path}${query ? `?${query}` : ''}`;
  } catch {
    return link.trim();
  }
}

export function feedItemDedupKey(item: Pick<ParsedFeedItem, 'guid' | 'url'>) {
  if (item.guid) return `guid:${item.guid}`;
  if (item.url) return `link:${normalizeFeedLink(item.url)}`;
  return null;
}

function truncate(text: string, length: number) {
  if (text.length <= length) return text;
  return `${text.slice(0, length).replace(/\s+\S*$/, '')}…`;
}

export function normalizeFeedItem(item: ParsedFeedItem, feedUrl: string): NormalizedFeedItem | null {
  const url = sanitizeFeedUrl(item.url, feedUrl, 'link');
  const dedupKey = feedItemDedupKey({ guid: item.guid, url });
  if (!dedupKey) return null;
  const baseUrl = url ?? feedUrl;
  const content = item.contentHtml ? feedHtmlToMarkdown(item.contentHtml, baseUrl) : '';
  const contentText = item.contentHtml ? feedHtmlToPlainText(item.contentHtml, baseUrl) : '';
  const summarySource = item.summaryHtml ? feedHtmlToPlainText(item.summaryHtml, baseUrl) : contentText;
  const wordCount = countFeedWords(contentText);
  const title = item.title || truncate(contentText, 80) || url || '';
  return {
    dedupKey,
    url,
    title,
    author: item.author,
    categories: item.categories,
    publishedAt: item.publishedAt,
    updatedAt: item.updatedAt,
    summary: summarySource ? truncate(summarySource, SUMMARY_LENGTH) : null,
    imageUrl: sanitizeFeedUrl(item.imageUrl, baseUrl, 'image') ?? firstMarkdownImage(content),
    content,
    contentKind: item.contentIsDedicated || wordCount >= FULL_TEXT_WORD_THRESHOLD ? 'full' : 'summary',
    wordCount
  };
}

function firstMarkdownImage(markdown: string) {
  const match = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/.exec(markdown);
  return match?.[1] ?? null;
}

function charsetFromContentType(contentType: string | null | undefined) {
  const match = /charset\s*=\s*"?([^";\s]+)/i.exec(contentType ?? '');
  return match?.[1] ?? null;
}

function charsetFromXmlDeclaration(bytes: Uint8Array) {
  const head = String.fromCharCode(...bytes.subarray(0, 200));
  const match = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([^"']+)["']/i.exec(head);
  return match?.[1] ?? null;
}

/**
 * Decodes a feed response: BOM, then XML declaration, then HTTP charset, then
 * the shared strict detector (UTF-8 first).
 */
export function decodeFeedBytes(bytes: Uint8Array, contentType?: string | null) {
  const hasBom = (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) ||
    (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
  if (hasBom) return decodeTextFile(bytes);
  for (const label of [charsetFromXmlDeclaration(bytes), charsetFromContentType(contentType)]) {
    if (!label) continue;
    try {
      return new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      // Wrong or unsupported declaration; fall through to detection.
    }
  }
  return decodeTextFile(bytes);
}
