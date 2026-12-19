import { isAllowedRemoteImageHostname } from '../../platform/remoteImageUrlGuard.js';

import { webListRuleOf } from './webListRule.js';

/** Query parameter names that usually carry a credential for a private feed. */
const CREDENTIAL_PARAM = /token|key|auth|secret|sig|pass|session|hash/i;

/** The feed address itself names this computer or a private-network host (a literal private IP, `localhost`, `.local`…). */
export function isPrivateNetworkFeedUrl(feedUrl: string) {
  try {
    return !isAllowedRemoteImageHostname(new URL(feedUrl).hostname);
  } catch {
    return false;
  }
}

/**
 * Whether a new subscription should stay off the cloud buffer by default: its
 * address carries a user name, password or credential-like parameter, or it
 * points to this computer or the local network (which the buffer cannot reach).
 * Only the address counts, not the global local-network switch, so turning that
 * switch on does not keep new internet feeds away from the buffer.
 */
export function isFeedUrlLocalOnlyByDefault(feedUrl: string) {
  let url: URL;
  try {
    url = new URL(feedUrl);
  } catch {
    return true;
  }
  if (url.username || url.password) return true;
  if (!isAllowedRemoteImageHostname(url.hostname)) return true;
  return [...url.searchParams.keys()].some((name) => CREDENTIAL_PARAM.test(name));
}

/** Fetcher-local settings keys (main library `settings`, never synced). */
// These keys address saved Cloud Fetching settings and state.
export const CLOUD_FETCHING_SETTINGS_KEY = 'feed_buffer_settings';
export const CLOUD_FETCHING_STATE_KEY = 'feed_buffer_state';

/** The cloud buffer this computer collects from. The token is kept in system secure storage, not here. */
export interface CloudFetchingSettings {
  managed?: boolean;
  enabled: boolean;
  url: string;
}

/**
 * Why talking to the buffer failed, so the page can say it in the reader's language:
 * - `unreachable`: no answer at all (offline, wrong host).
 * - `refused`: the token was not accepted (401).
 * - `missing`: nothing answered at that path (404).
 * - `edge`: Cloudflare answered instead of the Worker (429, 5xx, or a page that is not JSON),
 *   usually the free plan's daily limit or a Worker that failed.
 * - `unexpected`: JSON that is not what the Worker sends.
 * - `outdated`: the Worker speaks an older protocol than this Foliole; it has to be deployed again.
 * - `other`: anything else; the message says what.
 */
export type CloudFetchingErrorKind = 'edge' | 'missing' | 'other' | 'outdated' | 'refused' | 'unexpected' | 'unreachable';

const ERROR_KINDS: CloudFetchingErrorKind[] = ['edge', 'missing', 'other', 'outdated', 'refused', 'unexpected', 'unreachable'];

/**
 * The Worker protocol this Foliole speaks (`PROTOCOL_VERSION` in docs/cloud-fetching/worker.js).
 * A deployed copy does not update itself, so an older one is reported as `outdated`.
 */
export const CLOUD_FETCHING_PROTOCOL = 2;

/** Consecutive cloud failures after which a feed counts as one the buffer cannot fetch. */
export const CLOUD_FETCHING_SOURCE_FAILURE_LIMIT = 3;
/** The buffer runs every 5 minutes; no run for this long means it stopped. */
export const CLOUD_FETCHING_STALL_MS = 2 * 60 * 60 * 1000;

/** Where collecting stands; tied to the buffer address it was made with. */
export interface CloudFetchingState {
  /** The last collection stopped with more waiting in the buffer. */
  backlog: boolean;
  /** Subscriptions the buffer failed to fetch at least CLOUD_FETCHING_SOURCE_FAILURE_LIMIT times in a row, as of the last status. */
  cloudFailingSourceIds: string[];
  cursor: number;
  /** Subscriptions that got posts during an unfinished backlog; their automatic full text waits until it is all in. */
  fullTextSourceIds: string[];
  lastError: string | null;
  lastErrorKind: CloudFetchingErrorKind | null;
  lastReceived: number;
  /** When the buffer last ran on its own schedule, as its status said; null before its first run. */
  lastRunAt: string | null;
  lastSyncAt: string | null;
  /** Stored here but not yet confirmed to the buffer; sent first on the next collection. 0 when none. */
  pendingAckSeq: number;
  pushedFingerprint: string | null;
  pushedVersion: number;
  /** The buffer's database is near its size limit and stores nothing new until posts are collected. */
  storageFull: boolean;
  url: string;
}

export function normalizeCloudFetchingSettings(raw: unknown): CloudFetchingSettings {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    enabled: value.enabled === true,
    ...(value.managed === true ? { managed: true } : {}),
    url: typeof value.url === 'string' ? value.url.trim().replace(/\/+$/, '') : ''
  };
}

export function emptyCloudFetchingState(url: string): CloudFetchingState {
  return {
    backlog: false, cloudFailingSourceIds: [], cursor: 0, fullTextSourceIds: [], lastError: null, lastErrorKind: null,
    lastReceived: 0, lastRunAt: null, lastSyncAt: null, pendingAckSeq: 0, pushedFingerprint: null, pushedVersion: 0,
    storageFull: false, url
  };
}

export function normalizeCloudFetchingState(raw: unknown, url: string): CloudFetchingState {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  // Another buffer address starts over: its cursor and list version mean nothing here.
  if (value.url !== url) return emptyCloudFetchingState(url);
  const count = (field: unknown) => typeof field === 'number' && Number.isSafeInteger(field) && field >= 0 ? field : 0;
  const text = (field: unknown) => typeof field === 'string' ? field : null;
  const ids = (field: unknown) => Array.isArray(field) ? field.filter((id): id is string => typeof id === 'string') : [];
  const kind = ERROR_KINDS.find((candidate) => candidate === value.lastErrorKind) ?? null;
  return {
    backlog: value.backlog === true, cloudFailingSourceIds: ids(value.cloudFailingSourceIds), cursor: count(value.cursor),
    fullTextSourceIds: ids(value.fullTextSourceIds), lastError: text(value.lastError),
    lastErrorKind: kind ?? (text(value.lastError) === null ? null : 'other'), lastReceived: count(value.lastReceived),
    lastRunAt: text(value.lastRunAt), lastSyncAt: text(value.lastSyncAt), pendingAckSeq: count(value.pendingAckSeq),
    pushedFingerprint: text(value.pushedFingerprint), pushedVersion: count(value.pushedVersion), storageFull: value.storageFull === true, url
  };
}

/** What the buffer's `/v1/status` says about its own health. */
export interface CloudFetchingStatus {
  cloudFailingSourceIds: string[];
  lastRunAt: string | null;
  storageFull: boolean;
}

/** Reads `/v1/status` with the protocol the Worker speaks; null when the answer is not the Worker's. */
export function parseCloudFetchingStatus(payload: unknown): (CloudFetchingStatus & { protocol: number }) | null {
  if (!payload || typeof payload !== 'object') return null;
  const value = payload as Record<string, unknown>;
  if (typeof value.protocol !== 'number') return null;
  const failures = Array.isArray(value.sourceFailures) ? value.sourceFailures : [];
  const cloudFailingSourceIds = failures
    .filter((row): row is { failures: number; id: string } => !!row && typeof row === 'object'
      && typeof (row as { id?: unknown }).id === 'string' && typeof (row as { failures?: unknown }).failures === 'number')
    .filter((row) => row.failures >= CLOUD_FETCHING_SOURCE_FAILURE_LIMIT)
    .map((row) => row.id)
    .sort();
  return {
    cloudFailingSourceIds,
    lastRunAt: typeof value.lastRunAt === 'string' ? value.lastRunAt : null,
    protocol: value.protocol,
    storageFull: value.storageFull === true
  };
}

/**
 * The buffer stopped running: its last scheduled run is over two hours old.
 * One that has not run yet (just set up) does not count.
 */
export function isCloudFetchingStalled(lastRunAt: string | null, now: number) {
  if (!lastRunAt) return false;
  const ranAt = Date.parse(lastRunAt);
  return Number.isFinite(ranAt) && now - ranAt > CLOUD_FETCHING_STALL_MS;
}

/**
 * Checks a buffer address: https, or http only to this computer (a local
 * `wrangler dev`), since the token travels with every request.
 */
export function assertCloudFetchingUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Enter the address of your Cloud Fetching Worker.');
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('The buffer address must start with https://.');
  }
  return url;
}

/** The subscriptions the buffer fetches: every one not kept on this computer only. */
export function cloudFetchingSubscriptionList(subscriptions: { feedUrl: string; id: string; localOnly: boolean }[]) {
  // Web page subscriptions are read by this computer only: the buffer only understands feeds.
  return subscriptions.filter((subscription) => !subscription.localOnly && !webListRuleOf(subscription.feedUrl))
    .map((subscription) => ({ id: subscription.id, url: subscription.feedUrl }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

/** The deploy guide, with what it needs, what it costs and the terminal route. */
export const CLOUD_FETCHING_GUIDE_URL = 'https://github.com/campfirium/foliole/blob/dev/docs/cloud-fetching/README.md';

/**
 * A token for a new Worker: 24 random bytes as 48 hex characters, so it
 * pastes cleanly into Cloudflare's secret field and clears the 16-character minimum.
 */
export function generateCloudFetchingToken(fill: (bytes: Uint8Array<ArrayBuffer>) => void = (bytes) => { crypto.getRandomValues(bytes); }) {
  const bytes = new Uint8Array(24);
  fill(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
