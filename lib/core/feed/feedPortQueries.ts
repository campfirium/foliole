import type { DbPort } from '../sync/dbPort.js';

import {
  FEED_ITEM_BY_ID_SQL,
  FEED_ITEM_FILTER_SQL,
  FEED_ITEM_JOINS,
  FEED_LIST_READ_MAX,
  type FeedMarkReadQuery,
  feedUnreadPassQuery,
  FEED_UNREAD_COUNTS_SQL,
  feedItemListSql,
  type FeedItemListQuery,
  type FeedItemRow,
  toFeedItem,
  toFeedItemSummary
} from './feedItemQueries.js';
import { feedSearchCondition } from './feedSearchIndex.js';
import type { FeedItem, FeedItemSummary } from './feedStore.js';
import { FEED_SYNC_BULK_CHUNK, FEED_SYNC_WRITE_CHUNK, recordFeedItemStateChangesPort } from './feedSyncLocalState.js';

/**
 * Feed reads and writes for hosts that reach SQLite through a DbPort (the phones).
 * Phones only receive: subscriptions are the synced display projections, and every
 * query is the desktop's own SQL so both show the same posts in the same order.
 */

/** A subscription as a phone sees it: a display projection with its unread count. */
export interface FeedPhoneSource {
  id: string;
  title: string;
  siteUrl: string | null;
  iconData: string | null;
  groupName: string | null;
  fetcherDeviceName: string | null;
  /** The fetching computer left the sync group: nothing new will arrive until another computer takes over. */
  fetcherGone: boolean;
  unreadCount: number;
}

async function hasMainTable(db: DbPort, name: string) {
  return (await db.query("SELECT 1 AS present FROM main.sqlite_master WHERE type = 'table' AND name = ?", [name])).length > 0;
}

export async function listFeedSourcesPort(db: DbPort): Promise<FeedPhoneSource[]> {
  const fetcherState = await hasMainTable(db, 'sync_group_devices')
    ? `(SELECT d.state FROM main.sync_group_devices d WHERE d.device_identity_key = s.fetcher_device_key
        ORDER BY CASE d.state WHEN 'active' THEN 0 ELSE 1 END LIMIT 1)`
    : "'active'";
  const rows = await db.query<{
    fetcher_device_name: string | null; fetcher_state: string | null; group_name: string | null;
    icon_data: string | null; id: string; site_url: string | null; title: string;
  }>(`SELECT s.id, s.title, s.site_url, s.icon_data, s.group_name, s.fetcher_device_name, ${fetcherState} AS fetcher_state
    FROM feed.feed_sources s ORDER BY s.title COLLATE NOCASE, s.id`);
  const unread = new Map((await db.query<{ count: number; source_id: string }>(FEED_UNREAD_COUNTS_SQL))
    .map((row) => [row.source_id, Number(row.count)]));
  return rows.map((row) => ({
    fetcherDeviceName: row.fetcher_device_name,
    fetcherGone: row.fetcher_state !== 'active',
    groupName: row.group_name,
    iconData: row.icon_data,
    id: row.id,
    siteUrl: row.site_url,
    title: row.title,
    unreadCount: unread.get(row.id) ?? 0
  }));
}

/** Newest first; `query` matches title or body like the desktop Feed search. */
export async function listFeedItemsPort(db: DbPort, options: FeedItemListQuery = {}): Promise<FeedItemSummary[]> {
  const { params, reversed, sql } = feedItemListSql(options, { localSubscriptions: false });
  const rows = (await db.query<FeedItemRow & { [column: string]: unknown }>(sql, params)).map(toFeedItemSummary);
  return reversed ? rows.reverse() : rows;
}

export async function getFeedItemPort(db: DbPort, id: string): Promise<FeedItem | null> {
  const [row] = await db.query<FeedItemRow & { [column: string]: unknown }>(FEED_ITEM_BY_ID_SQL, [id]);
  return row ? toFeedItem(row) : null;
}

/** Marks posts read or unread and records each change for sync, in one transaction. */
export async function setFeedItemsReadPort(db: DbPort, input: {
  itemIds: readonly string[];
  now?: string;
  value: boolean;
}) {
  const now = input.now ?? new Date().toISOString();
  const value = input.value ? 1 : 0;
  const itemIds = [...new Set(input.itemIds)];
  return db.transaction(async (tx) => {
    const changed: string[] = [];
    // The posts that exist and differ from the wanted mark are found chunk by chunk, not one post at a time.
    for (let start = 0; start < itemIds.length; start += FEED_SYNC_BULK_CHUNK) {
      const chunk = itemIds.slice(start, start + FEED_SYNC_BULK_CHUNK);
      const current = new Map((await tx.query<{ id: string; value: number }>(
        `SELECT i.id AS id, COALESCE(s.is_read, 0) AS value FROM feed.feed_items i
          LEFT JOIN feed.feed_item_state s ON s.item_id = i.id WHERE i.id IN (${chunk.map(() => '?').join(', ')})`, chunk))
        .map((row) => [row.id, Number(row.value)]));
      for (const itemId of chunk) {
        if (!current.has(itemId) || current.get(itemId) === value) continue;
        changed.push(itemId);
      }
    }
    for (let start = 0; start < changed.length; start += FEED_SYNC_WRITE_CHUNK) {
      await tx.run(`INSERT INTO feed.feed_item_state (item_id, is_read, read_changed_at)
        SELECT value, ?, ? FROM json_each(?) WHERE true
        ON CONFLICT(item_id) DO UPDATE SET is_read = excluded.is_read, read_changed_at = excluded.read_changed_at`,
      [value, now, JSON.stringify(changed.slice(start, start + FEED_SYNC_WRITE_CHUNK))]);
    }
    await recordFeedItemStateChangesPort(tx, changed, now);
    return changed;
  });
}

/** Marks every unread post matching the list query as read; returns those posts so the change can be undone. */
export async function markFeedItemsReadPort(db: DbPort, query: FeedMarkReadQuery, now?: string) {
  const changed: string[] = [];
  for (;;) {
    const listed = await listFeedItemsPort(db, feedUnreadPassQuery(query));
    const unread = listed.filter((item) => !item.isRead).map((item) => item.id);
    const marked = await setFeedItemsReadPort(db, { itemIds: unread, value: true, ...(now ? { now } : {}) });
    changed.push(...marked);
    if (marked.length === 0 || listed.length < FEED_LIST_READ_MAX || query.filter === 'saved') return changed;
  }
}

/** A post that matched the library search, with a short window of text around the match instead of its body. */
export interface FeedPortSearchHit {
  excerptSource: string;
  fetchedAt: string;
  id: string;
  publishedAt: string | null;
  siteName: string | null;
  sourceId: string;
  title: string;
}

const FEED_SEARCH_WINDOW_BEFORE = 120;
const FEED_SEARCH_WINDOW_LENGTH = 360;
const FEED_SEARCH_MAX_TERMS = 6;

/**
 * Posts for the phones' library search: not saved as a live Topic (the Topic answers for itself), every term in the
 * title or body. Only a text window around the first term crosses the bridge, never the whole post.
 */
export async function searchFeedItemsPort(db: DbPort, terms: readonly string[], limit = 30): Promise<FeedPortSearchHit[]> {
  const needles = [...new Set(terms.map((term) => term.trim().toLowerCase()).filter(Boolean))].slice(0, FEED_SEARCH_MAX_TERMS);
  if (needles.length === 0) return [];
  const [first] = needles as [string, ...string[]];
  const match = feedSearchCondition(needles);
  const rows = await db.query<{
    excerpt_source: string | null; fetched_at: string; id: string; published_at: string | null;
    site_name: string | null; source_id: string; title: string;
  }>(`SELECT i.id, i.source_id, i.title, i.site_name, i.published_at, i.fetched_at,
      CASE WHEN instr(lower(i.content), ?) > 0
        THEN substr(i.content, max(1, instr(lower(i.content), ?) - ${FEED_SEARCH_WINDOW_BEFORE}), ${FEED_SEARCH_WINDOW_LENGTH})
        ELSE substr(COALESCE(i.content, ''), 1, ${FEED_SEARCH_WINDOW_LENGTH}) END AS excerpt_source
    ${FEED_ITEM_JOINS}
    WHERE ${FEED_ITEM_FILTER_SQL.all} AND (n.id IS NULL OR n.deleted_at IS NOT NULL) AND ${match.sql}
    ORDER BY i.sort_at DESC, i.id LIMIT ?`,
  [first, first, ...match.params, Math.max(1, Math.min(limit, 200))]);
  return rows.map((row) => ({
    excerptSource: row.excerpt_source ?? '', fetchedAt: row.fetched_at, id: row.id, publishedAt: row.published_at,
    siteName: row.site_name, sourceId: row.source_id, title: row.title
  }));
}
