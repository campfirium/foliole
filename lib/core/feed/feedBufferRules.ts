/** Query parameter names that usually carry a credential for a private feed. */
const CREDENTIAL_PARAM = /token|key|auth|secret|sig|pass|session|hash/i;

/**
 * Whether a new subscription should stay off the cloud buffer by default: its
 * address carries a user name, password or credential-like parameter, or it is
 * allowed to reach the local network (which the buffer could not reach anyway).
 */
export function isFeedUrlLocalOnlyByDefault(feedUrl: string, allowPrivateNetwork: boolean) {
  if (allowPrivateNetwork) return true;
  let url: URL;
  try {
    url = new URL(feedUrl);
  } catch {
    return true;
  }
  if (url.username || url.password) return true;
  return [...url.searchParams.keys()].some((name) => CREDENTIAL_PARAM.test(name));
}

/** Fetcher-local settings keys (main library `settings`, never synced). */
export const FEED_BUFFER_SETTINGS_KEY = 'feed_buffer_settings';
export const FEED_BUFFER_STATE_KEY = 'feed_buffer_state';

/** The cloud buffer this computer collects from. The token is kept in system secure storage, not here. */
export interface FeedBufferSettings {
  enabled: boolean;
  url: string;
}

/** Where collecting stands; tied to the buffer address it was made with. */
export interface FeedBufferState {
  /** The last collection stopped with more waiting in the buffer. */
  backlog: boolean;
  cursor: number;
  /** Subscriptions that got posts during an unfinished backlog; their automatic full text waits until it is all in. */
  fullTextSourceIds: string[];
  lastError: string | null;
  lastReceived: number;
  lastSyncAt: string | null;
  /** Stored here but not yet confirmed to the buffer; sent first on the next collection. 0 when none. */
  pendingAckSeq: number;
  pushedFingerprint: string | null;
  pushedVersion: number;
  url: string;
}

export function normalizeFeedBufferSettings(raw: unknown): FeedBufferSettings {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    enabled: value.enabled === true,
    url: typeof value.url === 'string' ? value.url.trim().replace(/\/+$/, '') : ''
  };
}

export function emptyFeedBufferState(url: string): FeedBufferState {
  return {
    backlog: false, cursor: 0, fullTextSourceIds: [], lastError: null, lastReceived: 0, lastSyncAt: null,
    pendingAckSeq: 0, pushedFingerprint: null, pushedVersion: 0, url
  };
}

export function normalizeFeedBufferState(raw: unknown, url: string): FeedBufferState {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  // Another buffer address starts over: its cursor and list version mean nothing here.
  if (value.url !== url) return emptyFeedBufferState(url);
  const count = (field: unknown) => typeof field === 'number' && Number.isSafeInteger(field) && field >= 0 ? field : 0;
  const text = (field: unknown) => typeof field === 'string' ? field : null;
  const ids = Array.isArray(value.fullTextSourceIds) ? value.fullTextSourceIds.filter((id): id is string => typeof id === 'string') : [];
  return {
    backlog: value.backlog === true, cursor: count(value.cursor), fullTextSourceIds: ids, lastError: text(value.lastError),
    lastReceived: count(value.lastReceived), lastSyncAt: text(value.lastSyncAt), pendingAckSeq: count(value.pendingAckSeq),
    pushedFingerprint: text(value.pushedFingerprint), pushedVersion: count(value.pushedVersion), url
  };
}

/**
 * Checks a buffer address: https, or http only to this computer (a local
 * `wrangler dev`), since the token travels with every request.
 */
export function assertFeedBufferUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Enter the address of your buffer Worker.');
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('The buffer address must start with https://.');
  }
  return url;
}

/** The subscriptions the buffer fetches: every one not kept on this computer only. */
export function feedBufferSubscriptionList(subscriptions: { feedUrl: string; id: string; localOnly: boolean }[]) {
  return subscriptions.filter((subscription) => !subscription.localOnly)
    .map((subscription) => ({ id: subscription.id, url: subscription.feedUrl }))
    .sort((left, right) => left.id.localeCompare(right.id));
}
