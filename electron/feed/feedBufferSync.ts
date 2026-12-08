import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';

import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import {
  assertFeedBufferUrl,
  feedBufferSubscriptionList,
  type FeedBufferState
} from '../../lib/core/feed/feedBufferRules.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import { ingestFeedItems, listFeedSubscriptions } from '../../lib/core/feed/feedStore.js';
import type { NormalizedFeedItem } from '../../lib/core/feed/normalizeFeedItem.js';
import type { FeedResponseInput, FeedResponseResult } from '../../lib/core/feed/processFeedResponse.js';

import type { FeedFetch } from './feedHttp.js';

const gunzipAsync = promisify(gunzip);

/** Entries asked for per page; the Worker also stops a page near 4 MB. */
export const FEED_BUFFER_PAGE_SIZE = 100;
/** Pages collected in one run at most, so one run cannot hold the fetch queue for long. */
const FEED_BUFFER_MAX_PAGES = 50;
const FEED_BUFFER_TIMEOUT_MS = 30_000;
/** A whole backlog from the buffer is kept, not cut to the newest posts like an ordinary fetch. */
const FEED_BUFFER_INGEST_LIMIT = Number.MAX_SAFE_INTEGER;

export interface FeedBufferConnection {
  token: string;
  url: string;
}

export interface FeedBufferDeps {
  connection: () => Promise<FeedBufferConnection | null>;
  fetch: FeedFetch;
  loadState: (url: string) => FeedBufferState | Promise<FeedBufferState>;
  now?: () => number;
  onInserted?: (sourceId: string, itemIds: string[]) => void;
  process: (input: FeedResponseInput) => Promise<FeedResponseResult>;
  saveState: (state: FeedBufferState) => void | Promise<void>;
  sidecarPath: () => string;
  withDatabase: <T>(run: (sqlite: DatabaseMigrationTarget) => T) => Promise<T>;
}

export interface FeedBufferSyncResult {
  error: string | null;
  inserted: number;
  received: number;
  status: 'disabled' | 'synced' | 'failed';
}

interface BufferEntry {
  body: string;
  contentType: string | null;
  kind: string;
  seq: number;
  sourceId: string;
}

interface EntriesPage {
  cursor: number;
  entries: BufferEntry[];
  hasMore: boolean;
}

export class FeedBufferError extends Error {}

function describeStatus(status: number) {
  if (status === 401) return 'The buffer refused the token.';
  if (status === 404) return 'No buffer answered at this address.';
  return `The buffer answered HTTP ${status}.`;
}

async function bufferRequest(deps: FeedBufferDeps, connection: FeedBufferConnection, method: string, path: string, body?: unknown) {
  let response: Response;
  try {
    response = await deps.fetch(`${connection.url}${path}`, {
      body: body === undefined ? null : JSON.stringify(body),
      credentials: 'omit',
      headers: { accept: 'application/json', authorization: `Bearer ${connection.token}`, 'content-type': 'application/json' },
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(FEED_BUFFER_TIMEOUT_MS)
    });
  } catch {
    throw new FeedBufferError('Could not reach the buffer.');
  }
  let payload: unknown = null;
  try { payload = await response.json(); } catch { /* reported by status below */ }
  return { payload: (payload ?? {}) as Record<string, unknown>, status: response.status };
}

/** Sends the subscription list when it changed since the last accepted push. */
async function pushSubscriptions(deps: FeedBufferDeps, connection: FeedBufferConnection, state: FeedBufferState, now: number) {
  const subscriptions = await deps.withDatabase((sqlite) => feedBufferSubscriptionList(listFeedSubscriptions(sqlite)));
  const fingerprint = createHash('sha256').update(JSON.stringify(subscriptions)).digest('hex');
  if (fingerprint === state.pushedFingerprint) return { ids: new Set(subscriptions.map((entry) => entry.id)), state };
  // Time-based versions stay ahead of the buffer even when local state was lost, e.g. after restoring a backup.
  let version = Math.max(state.pushedVersion + 1, now);
  let answer = await bufferRequest(deps, connection, 'PUT', '/v1/subscriptions', { subscriptions, version });
  if (answer.status === 409 && typeof answer.payload.version === 'number') {
    version = answer.payload.version + 1;
    answer = await bufferRequest(deps, connection, 'PUT', '/v1/subscriptions', { subscriptions, version });
  }
  if (answer.status !== 200) throw new FeedBufferError(describeStatus(answer.status));
  const next = { ...state, pushedFingerprint: fingerprint, pushedVersion: version };
  await deps.saveState(next);
  return { ids: new Set(subscriptions.map((entry) => entry.id)), state: next };
}

function parsePage(payload: Record<string, unknown>): EntriesPage {
  if (!Array.isArray(payload.entries) || typeof payload.cursor !== 'number') throw new FeedBufferError('The buffer sent an unexpected answer.');
  return { cursor: payload.cursor, entries: payload.entries as BufferEntry[], hasMore: payload.hasMore === true };
}

/** Decodes one stored entry into the posts it holds; entries that do not parse as a feed are skipped. */
async function entryItems(deps: FeedBufferDeps, entry: BufferEntry, feedUrl: string) {
  try {
    const bytes = await gunzipAsync(Buffer.from(entry.body, 'base64'));
    const parsed = await deps.process({ bytes: new Uint8Array(bytes), contentType: entry.contentType, url: feedUrl });
    return parsed.kind === 'feed' ? parsed.items : [];
  } catch {
    return [];
  }
}

async function storePage(deps: FeedBufferDeps, page: EntriesPage, pushedIds: Set<string>, now: number) {
  const subscriptions = await deps.withDatabase((sqlite) => listFeedSubscriptions(sqlite));
  const byId = new Map(subscriptions.map((subscription) => [subscription.id, subscription]));
  const bySource = new Map<string, NormalizedFeedItem[]>();
  for (const entry of page.entries) {
    const subscription = byId.get(entry.sourceId);
    // Removed meanwhile, or now fetched on this computer only.
    if (!subscription || subscription.localOnly || !pushedIds.has(subscription.id)) continue;
    const items = await entryItems(deps, entry, subscription.feedUrl);
    bySource.set(entry.sourceId, [...(bySource.get(entry.sourceId) ?? []), ...items]);
  }
  return deps.withDatabase((sqlite) => {
    let inserted = 0;
    if (bySource.size > 0) ensureFeedSidecar(sqlite, deps.sidecarPath());
    for (const [sourceId, items] of bySource) {
      const subscription = byId.get(sourceId)!;
      const ids = ingestFeedItems(sqlite, {
        firstFetch: false, items, limit: FEED_BUFFER_INGEST_LIMIT, now: new Date(now).toISOString(), siteName: subscription.title, sourceId
      });
      inserted += ids.length;
      if (ids.length > 0) deps.onInserted?.(sourceId, ids);
    }
    return inserted;
  });
}

/**
 * Collects what the cloud buffer stored since the last run: sends the
 * subscription list when it changed, then pages through new entries by cursor
 * and stores their posts through the same path as a direct fetch, which skips
 * posts already here. The cursor advances after each stored page.
 */
export async function syncFeedBuffer(deps: FeedBufferDeps): Promise<FeedBufferSyncResult> {
  const connection = await deps.connection();
  if (!connection) return { error: null, inserted: 0, received: 0, status: 'disabled' };
  const now = (deps.now ?? Date.now)();
  let state = await deps.loadState(connection.url);
  let received = 0;
  let inserted = 0;
  try {
    assertFeedBufferUrl(connection.url);
    const pushed = await pushSubscriptions(deps, connection, state, now);
    state = pushed.state;
    for (let pageIndex = 0; pageIndex < FEED_BUFFER_MAX_PAGES; pageIndex += 1) {
      const answer = await bufferRequest(deps, connection, 'GET', `/v1/entries?after=${state.cursor}&limit=${FEED_BUFFER_PAGE_SIZE}`);
      if (answer.status !== 200) throw new FeedBufferError(describeStatus(answer.status));
      const page = parsePage(answer.payload);
      received += page.entries.length;
      inserted += await storePage(deps, page, pushed.ids, now);
      state = { ...state, cursor: Math.max(state.cursor, page.cursor) };
      await deps.saveState(state);
      if (!page.hasMore) break;
    }
    await deps.saveState({ ...state, lastError: null, lastReceived: received, lastSyncAt: new Date(now).toISOString() });
    return { error: null, inserted, received, status: 'synced' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await deps.saveState({ ...state, lastError: message, lastReceived: received, lastSyncAt: new Date(now).toISOString() });
    return { error: message, inserted, received, status: 'failed' };
  }
}
