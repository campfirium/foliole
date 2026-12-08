import { decodeFeedBytes, normalizeFeedItem, type NormalizedFeedItem } from './normalizeFeedItem.js';
import { discoverFeedLinks, parseFeed } from './parseFeed.js';

export interface FeedResponseInput {
  bytes: Uint8Array;
  contentType: string | null;
  url: string;
}

export type FeedResponseResult =
  | { items: NormalizedFeedItem[]; kind: 'feed'; siteUrl: string | null; title: string }
  | { candidates: string[]; kind: 'page' };

function looksLikeHtml(text: string, contentType: string | null) {
  if (/text\/html|application\/xhtml/i.test(contentType ?? '')) return !/^\s*<\?xml|<(rss|feed|rdf:rdf)\b/i.test(text.slice(0, 2000));
  return /^\s*(<!doctype html|<html\b)/i.test(text);
}

/** Decodes, parses and sanitizes one feed response; runs off the main thread. */
export function processFeedResponse(input: FeedResponseInput): FeedResponseResult {
  const text = decodeFeedBytes(input.bytes, input.contentType);
  if (looksLikeHtml(text, input.contentType)) {
    return { candidates: discoverFeedLinks(text, input.url), kind: 'page' };
  }
  const feed = parseFeed(text);
  return {
    items: feed.items.flatMap((item) => normalizeFeedItem(item, input.url) ?? []),
    kind: 'feed',
    siteUrl: feed.siteUrl,
    title: feed.title
  };
}
