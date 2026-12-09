import { computeSyncContentHash } from '../database/syncState.js';
import { hashTextBody } from '../database/textBodyHash.js';
import { buildCanonicalSyncTombstone } from '../sync/canonicalSyncTombstone.js';
import { mergeReadingResumeStates, parseReadingResumeState, type ReadingResumeState } from '../sync/readingResumeState.js';

/**
 * Feed data that travels between devices. Every object lives in the attached
 * `feed` database; its sync identity lives in the main `sync_object_state`.
 * The subscription configuration (with feed addresses) travels only inside a
 * handoff, from the computer giving up fetching to the one taking it over.
 */
export const FEED_SYNC_OBJECT_TYPES = ['feed_source', 'feed_item', 'feed_item_state', 'feed_item_progress', 'feed_handoff'] as const;
export type FeedSyncObjectType = typeof FEED_SYNC_OBJECT_TYPES[number];

export function isFeedSyncObjectType(type: string): type is FeedSyncObjectType {
  return (FEED_SYNC_OBJECT_TYPES as readonly string[]).includes(type);
}

/** Business row that answers for each object type, keyed by the object id. */
export const FEED_SYNC_ROW_SOURCES: Readonly<Record<FeedSyncObjectType, { table: string; key: string }>> = {
  feed_handoff: { key: 'source_id', table: 'feed.feed_handoffs' },
  feed_item: { key: 'id', table: 'feed.feed_items' },
  feed_item_progress: { key: 'item_id', table: 'feed.feed_item_progress' },
  feed_item_state: { key: 'item_id', table: 'feed.feed_item_state' },
  feed_source: { key: 'id', table: 'feed.feed_sources' }
};

/**
 * Outbound payloads. A post's body is not in its payload: it travels as a blob
 * named by `body_blob_hash`, the way external documents carry theirs.
 */
export const FEED_SYNC_PAYLOAD_SQL: Readonly<Record<FeedSyncObjectType, string>> = {
  feed_source: `SELECT json_object('id', id, 'title', title, 'site_url', site_url, 'group_name', group_name,
    'url_fingerprint', url_fingerprint, 'fetcher_device_key', fetcher_device_key,
    'fetcher_device_name', fetcher_device_name, 'icon', icon_data) AS payload_json FROM feed.feed_sources WHERE id = ?`,
  feed_item: `SELECT json_patch(json_object('id', id, 'source_id', source_id, 'url', url, 'title', title, 'author', author,
    'site_name', site_name, 'published_at', published_at, 'summary', summary, 'image_url', image_url,
    'content_kind', content_kind, 'word_count', word_count, 'fetched_at', fetched_at, 'updated_at', updated_at,
    'sort_at', sort_at, 'dedup_key', dedup_key, 'body_blob_hash', body_hash),
    json_object('tags_json', tags_json)) AS payload_json
    FROM feed.feed_items WHERE id = ?`,
  feed_item_state: `SELECT json_object('item_id', item_id, 'is_read', is_read, 'read_changed_at', read_changed_at,
    'is_ignored', is_ignored, 'ignored_changed_at', ignored_changed_at) AS payload_json
    FROM feed.feed_item_state WHERE item_id = ?`,
  feed_item_progress: 'SELECT payload_json FROM feed.feed_item_progress WHERE item_id = ?',
  feed_handoff: 'SELECT payload_json FROM feed.feed_handoffs WHERE source_id = ?'
};

type Json = boolean | null | number | string | Json[] | { [key: string]: Json };

export function feedSyncContentHash(type: FeedSyncObjectType, payload: Record<string, unknown>) {
  return computeSyncContentHash(type as never, payload as Json);
}

export function feedSyncTombstoneHash(type: FeedSyncObjectType, objectId: string) {
  return computeSyncContentHash(type as never, buildCanonicalSyncTombstone(objectId));
}

/** Stable identity of a feed address that reveals nothing about it to other devices. */
export function feedUrlFingerprint(feedUrl: string) {
  let normalized = feedUrl.trim();
  try {
    const url = new URL(normalized);
    url.hash = '';
    normalized = url.toString();
  } catch {
    // Unparseable addresses never reach the subscription table; hash them as written.
  }
  return hashTextBody(`feed-url:${normalized}`);
}

export function feedBodyHash(content: string) {
  return hashTextBody(content);
}

export interface FeedItemStatePayload {
  item_id: string;
  is_read: number;
  read_changed_at: string | null;
  is_ignored: number;
  ignored_changed_at: string | null;
}

function pickField(left: [number, string | null], right: [number, string | null]): [number, string | null] {
  const [leftValue, leftAt] = left;
  const [rightValue, rightAt] = right;
  if ((leftAt ?? '') !== (rightAt ?? '')) return (leftAt ?? '') > (rightAt ?? '') ? left : right;
  // Same change time on two devices: keep the set value so every peer picks alike.
  return leftValue >= rightValue ? left : right;
}

/** Read and ignored merge field by field, newest change time first, so neither overwrites the other. */
export function mergeFeedItemStates(current: FeedItemStatePayload | null, incoming: FeedItemStatePayload): FeedItemStatePayload {
  if (!current) return incoming;
  const [isRead, readAt] = pickField([current.is_read, current.read_changed_at], [incoming.is_read, incoming.read_changed_at]);
  const [isIgnored, ignoredAt] = pickField(
    [current.is_ignored, current.ignored_changed_at], [incoming.is_ignored, incoming.ignored_changed_at]);
  return { ignored_changed_at: ignoredAt, is_ignored: isIgnored, is_read: isRead, item_id: incoming.item_id, read_changed_at: readAt };
}

export function parseFeedItemStatePayload(json: string): FeedItemStatePayload {
  const raw = JSON.parse(json) as Record<string, unknown>;
  const flag = (value: unknown) => value === 1 || value === true ? 1 : 0;
  const time = (value: unknown) => typeof value === 'string' && value ? value : null;
  if (typeof raw.item_id !== 'string' || !raw.item_id) throw new Error('feed_item_state_payload_invalid');
  return { ignored_changed_at: time(raw.ignored_changed_at), is_ignored: flag(raw.is_ignored), is_read: flag(raw.is_read),
    item_id: raw.item_id, read_changed_at: time(raw.read_changed_at) };
}

/** Where reading stopped (per body, with causal clocks like Topic resume) and when the post was last opened. */
export interface FeedItemProgressPayload {
  item_id: string;
  last_opened_at: string | null;
  resume: ReadingResumeState | null;
}

export function parseFeedItemProgressPayload(json: string): FeedItemProgressPayload {
  const raw = JSON.parse(json) as Record<string, unknown>;
  if (typeof raw.item_id !== 'string' || !raw.item_id) throw new Error('feed_item_progress_payload_invalid');
  const lastOpenedAt = typeof raw.last_opened_at === 'string' && raw.last_opened_at ? raw.last_opened_at : null;
  const resume = raw.resume ? parseReadingResumeState(JSON.stringify(raw.resume)) : null;
  return { item_id: raw.item_id, last_opened_at: lastOpenedAt, resume };
}

export function mergeFeedItemProgress(current: FeedItemProgressPayload | null, incoming: FeedItemProgressPayload): FeedItemProgressPayload {
  if (!current) return incoming;
  const lastOpenedAt = [current.last_opened_at, incoming.last_opened_at]
    .filter((value): value is string => value !== null).sort().at(-1) ?? null;
  const resume = current.resume && incoming.resume ? mergeReadingResumeStates(current.resume, incoming.resume)
    : current.resume ?? incoming.resume;
  return { item_id: incoming.item_id, last_opened_at: lastOpenedAt, resume };
}

export function serializeFeedItemProgress(payload: FeedItemProgressPayload) {
  return JSON.stringify({ item_id: payload.item_id, last_opened_at: payload.last_opened_at, resume: payload.resume });
}
