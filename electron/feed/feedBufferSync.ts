import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';

import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import {
  assertFeedBufferUrl,
  type FeedBufferErrorKind,
  type FeedBufferState,
  type FeedBufferStatus,
  feedBufferSubscriptionList,
  FEED_BUFFER_PROTOCOL,
  parseFeedBufferStatus
} from '../../lib/core/feed/feedBufferRules.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import { ingestFeedItems, listFeedSubscriptions } from '../../lib/core/feed/feedStore.js';
import type { NormalizedFeedItem } from '../../lib/core/feed/normalizeFeedItem.js';
import type { FeedResponseInput, FeedResponseResult } from '../../lib/core/feed/processFeedResponse.js';

import { type FeedFetcherDeps, refreshAllFeedSubscriptions, refreshFeedSubscriptions } from './feedFetcher.js';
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
  /**
   * A collection finished with nothing left in the buffer: once per
   * subscription that got posts, newest first, or null when they arrived in
   * an earlier run of the same backlog.
   */
  onCollected?: (sourceId: string, itemIds: string[] | null) => void;
  /** A stored entry did not read as a feed; it is skipped, not retried. */
  onUnreadableEntry?: (detail: { error: string; kind: string; seq: number; sourceId: string }) => void;
  process: (input: FeedResponseInput) => Promise<FeedResponseResult>;
  saveState: (state: FeedBufferState) => void | Promise<void>;
  sidecarPath: () => string;
  withDatabase: <T>(run: (sqlite: DatabaseMigrationTarget) => T) => Promise<T>;
}

export interface FeedBufferSyncResult {
  /** More is waiting in the buffer than one collection takes; fetching feeds directly waits until it is in. */
  backlog: boolean;
  error: string | null;
  errorKind: FeedBufferErrorKind | null;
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

export class FeedBufferError extends Error {
  constructor(message: string, readonly kind: FeedBufferErrorKind = 'other') {
    super(message);
  }
}

/**
 * Cloudflare itself answers 429 once the free plan's daily requests are used
 * up and 5xx when the Worker fails or runs out of CPU time; the Worker only
 * ever answers JSON, so a page that is not JSON came from Cloudflare too.
 */
function isEdgeStatus(status: number) {
  return status === 429 || status >= 500;
}

function statusError(status: number) {
  if (status === 401) return new FeedBufferError('The buffer refused the token.', 'refused');
  if (status === 404) return new FeedBufferError('No buffer answered at this address.', 'missing');
  if (isEdgeStatus(status)) return new FeedBufferError(`Cloudflare answered HTTP ${status} instead of the buffer.`, 'edge');
  return new FeedBufferError(`The buffer answered HTTP ${status}.`);
}

async function bufferRequest(deps: Pick<FeedBufferDeps, 'fetch'>, connection: FeedBufferConnection, method: string, path: string, body?: unknown) {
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
    throw new FeedBufferError('Could not reach the buffer.', 'unreachable');
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (response.status !== 200) throw statusError(response.status);
    throw new FeedBufferError('Cloudflare answered with a page instead of the buffer.', 'edge');
  }
  return { payload: (payload ?? {}) as Record<string, unknown>, status: response.status };
}

/** Asks the buffer how it is doing; also proves the address and token work. */
export async function readFeedBufferStatus(deps: Pick<FeedBufferDeps, 'fetch'>, connection: FeedBufferConnection): Promise<FeedBufferStatus> {
  assertFeedBufferUrl(connection.url);
  const answer = await bufferRequest(deps, connection, 'GET', '/v1/status');
  if (answer.status !== 200) throw statusError(answer.status);
  const parsed = parseFeedBufferStatus(answer.payload);
  if (!parsed) throw new FeedBufferError('The buffer sent an unexpected answer.', 'unexpected');
  const { protocol, ...status } = parsed;
  if (protocol < FEED_BUFFER_PROTOCOL) {
    throw new FeedBufferError(`The buffer Worker is an older version (protocol ${protocol}); deploy it again.`, 'outdated');
  }
  return status;
}

function errorDetail(error: unknown) {
  if (error instanceof FeedBufferError) return { kind: error.kind, message: error.message };
  return { kind: 'other' as const, message: error instanceof Error ? error.message : String(error) };
}

/** Sends the subscription list when it changed since the last accepted push. */
async function pushSubscriptions(deps: FeedBufferDeps, connection: FeedBufferConnection, state: FeedBufferState, now: number) {
  const subscriptions = await deps.withDatabase((sqlite) => feedBufferSubscriptionList(listFeedSubscriptions(sqlite)));
  const fingerprint = createHash('sha256').update(JSON.stringify(subscriptions)).digest('hex');
  if (fingerprint === state.pushedFingerprint) return state;
  // Time-based versions stay ahead of the buffer even when local state was lost, e.g. after restoring a backup.
  let version = Math.max(state.pushedVersion + 1, now);
  let answer = await bufferRequest(deps, connection, 'PUT', '/v1/subscriptions', { subscriptions, version });
  if (answer.status === 409 && typeof answer.payload.version === 'number') {
    version = answer.payload.version + 1;
    answer = await bufferRequest(deps, connection, 'PUT', '/v1/subscriptions', { subscriptions, version });
  }
  if (answer.status !== 200) throw statusError(answer.status);
  const next = { ...state, pushedFingerprint: fingerprint, pushedVersion: version };
  await deps.saveState(next);
  return next;
}

/** Tells the buffer everything up to the pending mark is stored here, so it clears those posts. */
async function acknowledge(deps: FeedBufferDeps, connection: FeedBufferConnection, state: FeedBufferState) {
  if (state.pendingAckSeq === 0) return state;
  const answer = await bufferRequest(deps, connection, 'POST', '/v1/ack', { upToSeq: state.pendingAckSeq });
  if (answer.status !== 200) throw statusError(answer.status);
  const next = { ...state, pendingAckSeq: 0 };
  await deps.saveState(next);
  return next;
}

function parsePage(payload: Record<string, unknown>): EntriesPage {
  if (!Array.isArray(payload.entries) || typeof payload.cursor !== 'number') throw new FeedBufferError('The buffer sent an unexpected answer.', 'unexpected');
  return { cursor: payload.cursor, entries: payload.entries as BufferEntry[], hasMore: payload.hasMore === true };
}

/** Decodes one stored entry into the posts it holds; an entry that does not parse as a feed is reported and skipped. */
async function entryItems(deps: FeedBufferDeps, entry: BufferEntry, feedUrl: string) {
  let error: string;
  try {
    const bytes = await gunzipAsync(Buffer.from(entry.body, 'base64'));
    const parsed = await deps.process({ bytes: new Uint8Array(bytes), contentType: entry.contentType, url: feedUrl });
    if (parsed.kind === 'feed') return parsed.items;
    error = `Not a feed (${parsed.kind}).`;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }
  deps.onUnreadableEntry?.({ error, kind: entry.kind, seq: entry.seq, sourceId: entry.sourceId });
  return [];
}

/**
 * Stores a page's posts through the same path as a direct fetch, which skips
 * posts already here. Posts of a subscription removed meanwhile are dropped;
 * one just set to this computer only still gets what the buffer fetched for it.
 */
async function storePage(deps: FeedBufferDeps, page: EntriesPage, now: number, insertedBySource: Map<string, string[]>) {
  const subscriptions = await deps.withDatabase((sqlite) => listFeedSubscriptions(sqlite));
  const byId = new Map(subscriptions.map((subscription) => [subscription.id, subscription]));
  const bySource = new Map<string, NormalizedFeedItem[]>();
  for (const entry of page.entries) {
    const subscription = byId.get(entry.sourceId);
    if (!subscription) continue;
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
      if (ids.length > 0) insertedBySource.set(sourceId, [...(insertedBySource.get(sourceId) ?? []), ...ids]);
    }
    return inserted;
  });
}

/** Posts collected for a subscription, newest first, as automatic full text picks them. */
function newestFirst(sqlite: DatabaseMigrationTarget, sourceId: string, itemIds: string[]) {
  return (sqlite.prepare(`SELECT id FROM feed.feed_items WHERE source_id = ? AND id IN (SELECT value FROM json_each(?))
    ORDER BY sort_at DESC, id`).all(sourceId, JSON.stringify(itemIds)) as { id: string }[]).map((row) => row.id);
}

/** Automatic full text once per subscription, after the whole backlog is in. */
async function announceCollected(deps: FeedBufferDeps, state: FeedBufferState, insertedBySource: Map<string, string[]>) {
  if (!deps.onCollected) return;
  const sorted = await deps.withDatabase((sqlite) => [...insertedBySource].map(([sourceId, ids]) => [sourceId, newestFirst(sqlite, sourceId, ids)] as const));
  for (const [sourceId, ids] of sorted) deps.onCollected(sourceId, ids);
  for (const sourceId of state.fullTextSourceIds) if (!insertedBySource.has(sourceId)) deps.onCollected(sourceId, null);
}

/**
 * Collects what the cloud buffer stored since the last run, then sends the
 * subscription list. In order: confirm a page stored last time but not yet
 * confirmed; page through new entries by cursor, storing each page and then
 * confirming it so the buffer clears it; once nothing is left, send the list
 * when it changed. Sending it only after collecting keeps a subscription just
 * set to this computer only, or handed to another computer, from losing posts
 * the buffer fetched for it. When one run cannot take everything, the list
 * waits and the result reports a backlog.
 */
export async function syncFeedBuffer(deps: FeedBufferDeps): Promise<FeedBufferSyncResult> {
  const connection = await deps.connection();
  if (!connection) return { backlog: false, error: null, errorKind: null, inserted: 0, received: 0, status: 'disabled' };
  const now = (deps.now ?? Date.now)();
  let state = await deps.loadState(connection.url);
  let received = 0;
  let inserted = 0;
  let backlog = true;
  const insertedBySource = new Map<string, string[]>();
  try {
    assertFeedBufferUrl(connection.url);
    // First, so an older Worker is caught before its answers are read, and for its own runs
    // and per-feed failures, which the computer cannot see from collecting alone.
    const status = await readFeedBufferStatus(deps, connection);
    state = await acknowledge(deps, connection, state);
    for (let pageIndex = 0; pageIndex < FEED_BUFFER_MAX_PAGES && backlog; pageIndex += 1) {
      const answer = await bufferRequest(deps, connection, 'GET', `/v1/entries?after=${state.cursor}&limit=${FEED_BUFFER_PAGE_SIZE}`);
      if (answer.status !== 200) throw statusError(answer.status);
      const page = parsePage(answer.payload);
      received += page.entries.length;
      inserted += await storePage(deps, page, now, insertedBySource);
      backlog = page.hasMore;
      const cursor = Math.max(state.cursor, page.cursor);
      // Stored first, then confirmed: a confirmation lost on the way is sent again next time.
      state = { ...state, cursor, pendingAckSeq: cursor > state.cursor ? cursor : state.pendingAckSeq };
      await deps.saveState(state);
      state = await acknowledge(deps, connection, state);
    }
    if (backlog) {
      const waiting = new Set([...state.fullTextSourceIds, ...insertedBySource.keys()]);
      state = { ...state, backlog: true, fullTextSourceIds: [...waiting].sort() };
    } else {
      state = await pushSubscriptions(deps, connection, { ...state, backlog: false }, now);
      await announceCollected(deps, state, insertedBySource);
      state = { ...state, fullTextSourceIds: [] };
    }
    state = { ...state, ...status };
    await deps.saveState({ ...state, lastError: null, lastErrorKind: null, lastReceived: received, lastSyncAt: new Date(now).toISOString() });
    return { backlog, error: null, errorKind: null, inserted, received, status: 'synced' };
  } catch (error) {
    const { kind, message } = errorDetail(error);
    // Posts stored before the failure get their full text once the buffer answers again and the rest is in.
    const waiting = new Set([...state.fullTextSourceIds, ...insertedBySource.keys()]);
    state = { ...state, fullTextSourceIds: [...waiting].sort() };
    await deps.saveState({ ...state, lastError: message, lastErrorKind: kind, lastReceived: received, lastSyncAt: new Date(now).toISOString() });
    // A buffer that fails never holds up fetching feeds directly.
    return { backlog: false, error: message, errorKind: kind, inserted, received, status: 'failed' };
  }
}

/**
 * A refresh on the fetching computer: collect from the buffer first, then
 * fetch the given subscriptions (all when null) directly. While a backlog is
 * still being collected the direct fetch waits for a later round, so its gap
 * check never judges posts the buffer still holds as missing.
 */
export async function refreshFeedsAfterBuffer(
  bufferDeps: FeedBufferDeps,
  fetcherDeps: FeedFetcherDeps,
  sourceIds: string[] | null,
  onFailed?: (error: string | null) => void
) {
  const buffer = await syncFeedBuffer(bufferDeps);
  if (buffer.status === 'failed') onFailed?.(buffer.error);
  if (buffer.backlog) return [];
  return sourceIds ? refreshFeedSubscriptions(fetcherDeps, sourceIds) : refreshAllFeedSubscriptions(fetcherDeps);
}
