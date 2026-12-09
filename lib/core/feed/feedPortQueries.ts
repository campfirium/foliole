import type { DbPort } from '../sync/dbPort.js';

import {
  FEED_ITEM_BY_ID_SQL,
  FEED_UNREAD_COUNTS_SQL,
  feedItemListSql,
  feedItemStateWriteSql,
  type FeedItemListQuery,
  type FeedItemRow,
  toFeedItem,
  toFeedItemSummary
} from './feedItemQueries.js';
import type { FeedItem, FeedItemSummary } from './feedStore.js';
import { recordFeedSyncChangePort } from './feedSyncLocalState.js';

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
  const { params, sql } = feedItemListSql(options, { localSubscriptions: false });
  return (await db.query<FeedItemRow & { [column: string]: unknown }>(sql, params)).map(toFeedItemSummary);
}

export async function getFeedItemPort(db: DbPort, id: string): Promise<FeedItem | null> {
  const [row] = await db.query<FeedItemRow & { [column: string]: unknown }>(FEED_ITEM_BY_ID_SQL, [id]);
  return row ? toFeedItem(row) : null;
}

/**
 * Sets read or ignored on posts and records each change for sync, in one transaction.
 * Each field keeps its own change time, so neither overwrites the other on another device.
 */
export async function setFeedItemStatePort(db: DbPort, input: {
  field: 'read' | 'ignored';
  itemIds: readonly string[];
  now?: string;
  value: boolean;
}) {
  const now = input.now ?? new Date().toISOString();
  const value = input.value ? 1 : 0;
  const statements = feedItemStateWriteSql(input.field);
  return db.transaction(async (tx) => {
    const changed: string[] = [];
    for (const itemId of new Set(input.itemIds)) {
      if ((await tx.query(statements.exists, [itemId])).length === 0) continue;
      const [row] = await tx.query<{ value: number }>(statements.current, [itemId]);
      if (Number(row?.value ?? 0) === value) continue;
      await tx.run(statements.upsert, [itemId, value, now]);
      await recordFeedSyncChangePort(tx, 'feed_item_state', itemId, now);
      changed.push(itemId);
    }
    return changed;
  });
}

/** Marks every unread post matching the list query as read; returns those posts so the change can be undone. */
export async function markFeedItemsReadPort(db: DbPort, query: Omit<FeedItemListQuery, 'keepIds' | 'limit'>, now?: string) {
  const unread = (await listFeedItemsPort(db, { ...query, limit: 2000 })).filter((item) => !item.isRead).map((item) => item.id);
  return setFeedItemStatePort(db, { field: 'read', itemIds: unread, value: true, ...(now ? { now } : {}) });
}
