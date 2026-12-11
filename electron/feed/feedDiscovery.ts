import type { FeedResponseInput, FeedResponseResult } from '../../lib/core/feed/processFeedResponse.js';

import { requestFeed, type FeedFetch, type FeedHttpResult } from './feedHttp.js';

export interface FeedLoadDeps {
  fetch: FeedFetch;
  process: (input: FeedResponseInput) => Promise<FeedResponseResult>;
}

export class FeedSubscriptionError extends Error {}

/** The server answered, with a status that is not the feed. */
export class FeedStatusError extends FeedSubscriptionError {
  constructor(readonly status: number) {
    super(describeHttpStatus(status));
  }
}

export function describeHttpStatus(status: number) {
  return `Feed server answered HTTP ${status}.`;
}

export async function loadFeed(deps: FeedLoadDeps, url: string, allowPrivateNetwork: boolean) {
  const response = await requestFeed(deps.fetch, { allowPrivateNetwork, url });
  if (response.kind === 'http-error') throw new FeedStatusError(response.status);
  if (response.kind !== 'ok') throw new FeedSubscriptionError('Feed returned no content.');
  const parsed = await deps.process({ bytes: response.bytes, contentType: response.contentType, url: response.finalUrl });
  return { parsed, response };
}

/** Where sites commonly publish a feed when the home page declares none. */
const FEED_FALLBACK_PATHS = ['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml', '/index.xml'];

type LoadedFeed = Awaited<ReturnType<typeof loadFeed>>;

/**
 * Finds the feed behind a web page: its declared feeds first, then the usual
 * feed paths on the same site. The first address that is a feed wins.
 */
export async function sniffFeed(deps: FeedLoadDeps, pageUrl: string, candidates: string[], allowPrivateNetwork: boolean) {
  const origin = new URL(pageUrl).origin;
  const tried = new Set([pageUrl]);
  const queue = [...candidates, ...FEED_FALLBACK_PATHS.map((path) => `${origin}${path}`)];
  for (const candidate of queue) {
    if (tried.has(candidate)) continue;
    tried.add(candidate);
    let loaded: LoadedFeed;
    try {
      loaded = await loadFeed(deps, candidate, allowPrivateNetwork);
    } catch {
      continue;
    }
    if (loaded.parsed.kind !== 'page') return { feedUrl: candidate, ...loaded };
  }
  throw new FeedSubscriptionError('No feed was found at this address.');
}

/**
 * Only a feed for a whole site (`/index.xml`, `/feed`) may be replaced by what
 * the home page offers; a category or author feed would silently widen.
 */
function isSiteWideFeedAddress(url: URL) {
  return url.pathname.split('/').filter(Boolean).length <= 1 && !url.search;
}

/** Looks on the home page for the feed that replaced a site-wide address answering 404 or 410. */
export async function findMovedFeed(deps: FeedLoadDeps, input: {
  allowPrivateNetwork: boolean;
  feedUrl: string;
  siteUrl: string | null;
  status: number;
}) {
  const address = new URL(input.feedUrl);
  if ((input.status !== 404 && input.status !== 410) || !isSiteWideFeedAddress(address)) return null;
  const home = input.siteUrl ?? `${address.origin}/`;
  try {
    const loaded = await loadFeed(deps, home, input.allowPrivateNetwork);
    if (loaded.parsed.kind !== 'page') return { feedUrl: home, ...loaded };
    return await sniffFeed(deps, loaded.response.kind === 'ok' ? loaded.response.finalUrl : home, loaded.parsed.candidates, input.allowPrivateNetwork);
  } catch {
    return null;
  }
}

export type FeedOkResponse = Extract<FeedHttpResult, { kind: 'ok' }>;
