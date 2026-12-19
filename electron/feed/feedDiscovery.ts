import type { FeedAnchorCandidates } from '../../lib/core/feed/discoverFeedAnchors.js';
import type { FeedResponseInput, FeedResponseResult } from '../../lib/core/feed/processFeedResponse.js';
import { webListRuleOf } from '../../lib/core/feed/webListRule.js';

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

export async function loadFeed(deps: FeedLoadDeps, url: string, allowPrivateNetwork: boolean, timeoutMs?: number) {
  const response = await requestFeed(deps.fetch, { allowPrivateNetwork, url, ...(timeoutMs ? { timeoutMs } : {}) });
  if (response.kind === 'http-error') throw new FeedStatusError(response.status);
  if (response.kind !== 'ok') throw new FeedSubscriptionError('Feed returned no content.');
  const parsed = await deps.process({
    bytes: response.bytes, contentType: response.contentType, url: response.finalUrl, webList: webListRuleOf(url)
  });
  return { parsed, response };
}

/** Where sites commonly publish a feed when the home page declares none. */
const FEED_FALLBACK_PATHS = ['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml', '/index.xml'];

type LoadedFeed = Awaited<ReturnType<typeof loadFeed>>;

/** A link found in the page body is only probed briefly; the usual feed paths keep the full wait. */
const ANCHOR_PROBE_TIMEOUT_MS = 5_000;

interface SniffCandidate {
  allowPrivateNetwork: boolean;
  timeoutMs?: number;
  url: string;
}

/**
 * Finds the feed behind a web page: its declared feeds first, then feed links
 * on the page from the same site, then the usual feed paths, and last feed
 * links to other sites (which never inherit the private-network permission).
 * The first address that is a feed wins.
 */
export async function sniffFeed(
  deps: FeedLoadDeps,
  pageUrl: string,
  candidates: string[],
  allowPrivateNetwork: boolean,
  anchors?: FeedAnchorCandidates
) {
  const origin = new URL(pageUrl).origin;
  const tried = new Set([pageUrl]);
  const probe = (urls: string[], privateNetwork: boolean): SniffCandidate[] =>
    urls.map((url) => ({ allowPrivateNetwork: privateNetwork, timeoutMs: ANCHOR_PROBE_TIMEOUT_MS, url }));
  const queue: SniffCandidate[] = [
    ...candidates.map((url) => ({ allowPrivateNetwork, url })),
    ...probe(anchors?.sameSite ?? [], allowPrivateNetwork),
    ...FEED_FALLBACK_PATHS.map((path) => ({ allowPrivateNetwork, url: `${origin}${path}` })),
    ...probe(anchors?.crossSite ?? [], false)
  ];
  for (const candidate of queue) {
    if (tried.has(candidate.url)) continue;
    tried.add(candidate.url);
    let loaded: LoadedFeed;
    try {
      loaded = await loadFeed(deps, candidate.url, candidate.allowPrivateNetwork, candidate.timeoutMs);
    } catch {
      continue;
    }
    if (loaded.parsed.kind !== 'page') return { feedUrl: candidate.url, ...loaded };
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
    // A feed that moved is looked for on the site itself, never by following links to other sites.
    const sameSite = loaded.parsed.anchors ? { crossSite: [], sameSite: loaded.parsed.anchors.sameSite } : undefined;
    return await sniffFeed(deps, loaded.response.kind === 'ok' ? loaded.response.finalUrl : home, loaded.parsed.candidates, input.allowPrivateNetwork, sameSite);
  } catch {
    return null;
  }
}

export type FeedOkResponse = Extract<FeedHttpResult, { kind: 'ok' }>;
