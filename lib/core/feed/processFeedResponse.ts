import { discoverFeedAnchors, type FeedAnchorCandidates } from './discoverFeedAnchors.js';
import { decodeFeedBytes, normalizeFeedItem, type NormalizedFeedItem } from './normalizeFeedItem.js';
import { discoverFeedLinks, parseFeed } from './parseFeed.js';
import { extractWebLists, webListFeedItems, type WebPageLists } from './webListExtract.js';

export interface FeedResponseInput {
  bytes: Uint8Array;
  contentType: string | null;
  url: string;
  /** Read the page as the post list of this address shape instead of as a feed. */
  webList?: string | null;
}

/**
 * How to reach a feed's older posts: a link to follow page by page, or the
 * WordPress `paged` parameter on the subscription address.
 */
export type FeedPagination = { kind: 'link'; url: string } | { kind: 'wordpress' };

export type FeedResponseResult =
  | { items: NormalizedFeedItem[]; kind: 'feed'; pagination?: FeedPagination | null; siteUrl: string | null; title: string }
  | { anchors?: FeedAnchorCandidates; candidates: string[]; kind: 'page'; web?: WebPageLists };

function looksLikeHtml(text: string, contentType: string | null) {
  if (/text\/html|application\/xhtml/i.test(contentType ?? '')) return !/^\s*<\?xml|<(rss|feed|rdf:rdf)\b/i.test(text.slice(0, 2000));
  return /^\s*(<!doctype html|<html\b)/i.test(text);
}

function feedPagination(nextPageUrl: string | null, generator: string | null, url: string): FeedPagination | null {
  if (nextPageUrl) {
    try {
      const resolved = new URL(nextPageUrl, url);
      if (/^https?:$/.test(resolved.protocol)) return { kind: 'link', url: resolved.toString() };
    } catch {
      // An unreadable link reads as none.
    }
  }
  return /wordpress\.org/i.test(generator ?? '') ? { kind: 'wordpress' } : null;
}

function readWebList(html: string, url: string, shape: string): FeedResponseResult {
  const page = extractWebLists(html, url);
  const list = page.lists.find((entry) => entry.shape === shape);
  if (!list) throw new Error('No posts were found on this page. Its layout may have changed.');
  return {
    items: webListFeedItems(list).flatMap((item) => normalizeFeedItem(item, url) ?? []),
    kind: 'feed',
    pagination: null,
    siteUrl: url,
    title: page.title
  };
}

/** Decodes, parses and sanitizes one feed response; runs off the main thread. */
export function processFeedResponse(input: FeedResponseInput): FeedResponseResult {
  const text = decodeFeedBytes(input.bytes, input.contentType);
  if (input.webList) return readWebList(text, input.url, input.webList);
  if (looksLikeHtml(text, input.contentType)) {
    return {
      anchors: discoverFeedAnchors(text, input.url),
      candidates: discoverFeedLinks(text, input.url),
      kind: 'page',
      web: extractWebLists(text, input.url)
    };
  }
  const feed = parseFeed(text);
  return {
    items: feed.items.flatMap((item) => normalizeFeedItem(item, input.url) ?? []),
    kind: 'feed',
    pagination: feedPagination(feed.nextPageUrl ?? null, feed.generator ?? null, input.url),
    siteUrl: feed.siteUrl,
    title: feed.title
  };
}
