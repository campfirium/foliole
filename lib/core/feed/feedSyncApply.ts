import type { DbPort } from '../sync/dbPort.js';
import { asObject, integer, text } from '../sync/syncObjectPayloadValues.js';
import type { SyncObjectRecord } from '../sync/syncObjectRecord.js';

import {
  FEED_SYNC_PAYLOAD_SQL,
  feedBodyHash,
  feedSyncContentHash,
  feedSyncTombstoneHash,
  type FeedSyncObjectType,
  mergeFeedItemProgress,
  mergeFeedItemStates,
  parseFeedItemProgressPayload,
  parseFeedItemStatePayload,
  serializeFeedItemProgress
} from './feedSyncPayloads.js';
import { feedTopicNodeIdFor } from './feedTopicId.js';

/** Types whose concurrent writes merge instead of one replacing the other. */
export const FEED_MERGED_SYNC_OBJECT_TYPES = ['feed_item_state', 'feed_item_progress'] as const;

export function isFeedMergedSyncObjectType(type: string): type is typeof FEED_MERGED_SYNC_OBJECT_TYPES[number] {
  return (FEED_MERGED_SYNC_OBJECT_TYPES as readonly string[]).includes(type);
}

function assertTombstone(record: SyncObjectRecord) {
  if (record.content_hash !== feedSyncTombstoneHash(record.object_type as FeedSyncObjectType, record.object_id)) {
    throw new Error(`sync_content_hash_mismatch:${record.object_type}`);
  }
}

function assertHash(record: SyncObjectRecord, payload: Record<string, unknown>) {
  if (feedSyncContentHash(record.object_type as FeedSyncObjectType, payload) !== record.content_hash) {
    throw new Error(`sync_content_hash_mismatch:${record.object_type}`);
  }
}

/** Last-writer-wins Feed objects: subscription projections and posts. Returns false when the record was not applied. */
export async function applyFeedReplacedObject(port: DbPort, record: SyncObjectRecord): Promise<boolean> {
  if (record.deleted_at) {
    assertTombstone(record);
    if (record.object_type === 'feed_source') await port.run('DELETE FROM feed.feed_sources WHERE id = ?', [record.object_id]);
    else if (record.object_type === 'feed_handoff') await port.run('DELETE FROM feed.feed_handoffs WHERE source_id = ?', [record.object_id]);
    else await port.run('DELETE FROM feed.feed_items WHERE id = ?', [record.object_id]);
    return true;
  }
  const payload = asObject(record);
  if (record.object_type === 'feed_handoff') {
    if (text(payload.source_id) !== record.object_id) throw new Error('feed_handoff_payload_invalid');
    assertHash(record, payload);
    await port.run(`INSERT INTO feed.feed_handoffs (source_id, payload_json) VALUES (?, ?)
      ON CONFLICT(source_id) DO UPDATE SET payload_json = excluded.payload_json`, [record.object_id, JSON.stringify(payload)]);
    return true;
  }
  if (text(payload.id) !== record.object_id) throw new Error(`${record.object_type}_payload_invalid`);
  if (record.object_type === 'feed_source') {
    assertHash(record, payload);
    await port.run(`INSERT INTO feed.feed_sources (id, title, site_url, group_name, url_fingerprint, fetcher_device_key, fetcher_device_name, icon_data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, site_url = excluded.site_url,
        group_name = excluded.group_name, url_fingerprint = excluded.url_fingerprint,
        fetcher_device_key = excluded.fetcher_device_key, fetcher_device_name = excluded.fetcher_device_name,
        icon_data = COALESCE(excluded.icon_data, icon_data)`, [
      record.object_id, text(payload.title) ?? '', text(payload.site_url), text(payload.group_name),
      text(payload.url_fingerprint) ?? '', text(payload.fetcher_device_key), text(payload.fetcher_device_name),
      text(payload.icon)
    ]);
    return true;
  }
  const { content, ...canonical } = payload;
  assertHash(record, canonical);
  if (typeof content !== 'string' || feedBodyHash(content) !== text(payload.body_blob_hash)) {
    throw new Error('feed_item_body_invalid');
  }
  const sourceId = text(payload.source_id) ?? '';
  const dedupKey = text(payload.dedup_key);
  await port.run(`INSERT INTO feed.feed_items (id, source_id, url, title, author, site_name, published_at, summary, image_url,
      content, content_kind, word_count, fetched_at, updated_at, sort_at, topic_node_id, body_hash, dedup_key, tags_json, compacted_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
      source_id = excluded.source_id, url = excluded.url, title = excluded.title, author = excluded.author,
      site_name = excluded.site_name, published_at = excluded.published_at, summary = excluded.summary,
      image_url = excluded.image_url, content = excluded.content, content_kind = excluded.content_kind,
      word_count = excluded.word_count, fetched_at = excluded.fetched_at, updated_at = excluded.updated_at,
      sort_at = excluded.sort_at, body_hash = excluded.body_hash, dedup_key = excluded.dedup_key,
      tags_json = excluded.tags_json, compacted_at = excluded.compacted_at`, [
    record.object_id, sourceId, text(payload.url), text(payload.title) ?? '', text(payload.author), text(payload.site_name),
    text(payload.published_at), text(payload.summary), text(payload.image_url), content,
    text(payload.content_kind) === 'full' ? 'full' : 'summary', integer(payload.word_count),
    text(payload.fetched_at) ?? record.updated_at, text(payload.updated_at) ?? record.updated_at,
    text(payload.sort_at) ?? record.updated_at, feedTopicNodeIdFor(record.object_id), text(payload.body_blob_hash), dedupKey,
    text(payload.tags_json), text(payload.compacted_at)
  ]);
  // A computer that later takes over fetching must know this post was already seen.
  if (dedupKey) {
    await port.run('INSERT OR IGNORE INTO feed.feed_item_dedup (source_id, dedup_key, item_id) VALUES (?, ?, ?)',
      [sourceId, dedupKey, record.object_id]);
  }
  return true;
}

interface StoredState { content_hash: string; deleted_at: string | null; updated_at: string }

/**
 * Read marks and reading progress merge with what this device holds.
 * Returns the record to store as current state (with the merged hash), or null when nothing changed.
 */
export async function applyFeedMergedObject(port: DbPort, record: SyncObjectRecord): Promise<SyncObjectRecord | null> {
  const [stored] = await port.query<StoredState & Record<string, unknown>>(
    'SELECT content_hash, deleted_at, updated_at FROM sync_object_state WHERE object_type = ? AND object_id = ?',
    [record.object_type, record.object_id]);
  if (record.deleted_at || !record.payload_json) {
    assertTombstone(record);
    if (stored?.deleted_at && stored.updated_at >= record.updated_at) return null;
    const table = record.object_type === 'feed_item_state' ? 'feed.feed_item_state' : 'feed.feed_item_progress';
    await port.run(`DELETE FROM ${table} WHERE item_id = ?`, [record.object_id]);
    return record;
  }
  // A deletion newer than this change wins: the post is gone everywhere.
  if (stored?.deleted_at && stored.updated_at >= record.updated_at) return null;
  const type = record.object_type as 'feed_item_state' | 'feed_item_progress';
  const [current] = await port.query<{ payload_json: string }>(FEED_SYNC_PAYLOAD_SQL[type], [record.object_id]);
  if (type === 'feed_item_state') {
    const incoming = parseFeedItemStatePayload(record.payload_json);
    // Checked as sent: a record queued before an upgrade may carry fields this version no longer reads.
    assertHash(record, JSON.parse(record.payload_json) as Record<string, unknown>);
    if (incoming.item_id !== record.object_id) throw new Error('feed_item_state_payload_invalid');
    const merged = mergeFeedItemStates(current ? parseFeedItemStatePayload(current.payload_json) : null, incoming);
    const hash = feedSyncContentHash(type, { ...merged });
    if (current && stored?.content_hash === hash && !stored.deleted_at) return null;
    await port.run(`INSERT INTO feed.feed_item_state (item_id, is_read, read_changed_at)
      VALUES (?, ?, ?) ON CONFLICT(item_id) DO UPDATE SET is_read = excluded.is_read,
        read_changed_at = excluded.read_changed_at`,
    [merged.item_id, merged.is_read, merged.read_changed_at]);
    return { ...record, content_hash: hash, payload_json: JSON.stringify(merged) };
  }
  const incoming = parseFeedItemProgressPayload(record.payload_json);
  assertHash(record, JSON.parse(serializeFeedItemProgress(incoming)) as Record<string, unknown>);
  if (incoming.item_id !== record.object_id) throw new Error('feed_item_progress_payload_invalid');
  const merged = mergeFeedItemProgress(current ? parseFeedItemProgressPayload(current.payload_json) : null, incoming);
  const payload = serializeFeedItemProgress(merged);
  const hash = feedSyncContentHash(type, JSON.parse(payload) as Record<string, unknown>);
  if (current && stored?.content_hash === hash && !stored.deleted_at) return null;
  await port.run(`INSERT INTO feed.feed_item_progress (item_id, payload_json) VALUES (?, ?)
    ON CONFLICT(item_id) DO UPDATE SET payload_json = excluded.payload_json`, [merged.item_id, payload]);
  return { ...record, content_hash: hash, payload_json: payload };
}
