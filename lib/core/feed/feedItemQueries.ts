import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import type { FeedItem, FeedItemFilter, FeedItemSummary, FeedLibraryState } from './feedStore.js';
import { recordFeedSyncChange } from './feedSyncLocalState.js';
import { feedTopicNodeIdFor } from './feedTopicId.js';

export const FEED_ITEM_SUMMARY_COLUMNS = `i.id, i.source_id, i.url, i.title, i.author, i.site_name, i.published_at, i.summary,
  i.image_url, i.content_kind, i.word_count, i.fetched_at, i.topic_node_id,
  COALESCE(s.is_read, 0) AS is_read, COALESCE(s.is_ignored, 0) AS is_ignored,
  CASE WHEN n.id IS NULL THEN 'none' WHEN n.deleted_at IS NULL THEN 'saved' ELSE 'trash' END AS library_state`;

export const FEED_ITEM_JOINS = `FROM feed.feed_items i
  LEFT JOIN feed.feed_item_state s ON s.item_id = i.id
  LEFT JOIN main.nodes n ON n.id = i.topic_node_id`;

export const FEED_ITEM_FILTER_SQL: Record<FeedItemFilter, string> = {
  all: 'COALESCE(s.is_ignored, 0) = 0',
  ignored: 'COALESCE(s.is_ignored, 0) = 1',
  saved: 'n.id IS NOT NULL',
  unread: 'COALESCE(s.is_read, 0) = 0 AND COALESCE(s.is_ignored, 0) = 0'
};

export interface FeedItemRow {
  id: string;
  source_id: string;
  url: string | null;
  title: string;
  author: string | null;
  site_name: string | null;
  published_at: string | null;
  summary: string | null;
  image_url: string | null;
  content_kind: 'summary' | 'full';
  word_count: number;
  fetched_at: string;
  topic_node_id: string | null;
  is_read: number;
  is_ignored: number;
  library_state: FeedLibraryState;
  content?: string;
  source_site_url?: string | null;
  tags_json?: string | null;
  updated_at?: string;
}

export function toFeedItemSummary(row: FeedItemRow): FeedItemSummary {
  return {
    id: row.id,
    sourceId: row.source_id,
    url: row.url,
    title: row.title,
    author: row.author,
    siteName: row.site_name,
    publishedAt: row.published_at,
    summary: row.summary,
    imageUrl: row.image_url,
    contentKind: row.content_kind,
    wordCount: row.word_count,
    fetchedAt: row.fetched_at,
    topicNodeId: row.topic_node_id ?? feedTopicNodeIdFor(row.id),
    isRead: row.is_read === 1,
    isIgnored: row.is_ignored === 1,
    libraryState: row.library_state
  };
}

export interface FeedItemListQuery {
  filter?: FeedItemFilter;
  /** Posts that stay listed even after leaving the filter, e.g. the one just opened. */
  keepIds?: readonly string[];
  limit?: number;
  query?: string;
  sourceId?: string;
  /** Posts of every subscription filed under this group. */
  groupName?: string;
}

/**
 * The list query, shared by desktop and phones. Phones have no fetch-side subscription table,
 * so group membership there comes from the synced projections alone.
 */
export function feedItemListSql(options: FeedItemListQuery = {}, host: { localSubscriptions: boolean } = { localSubscriptions: true }) {
  const limit = Math.max(1, Math.min(options.limit ?? 500, 2000));
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (options.sourceId) {
    where.push('i.source_id = ?');
    params.push(options.sourceId);
  }
  if (options.groupName) {
    where.push(host.localSubscriptions
      ? `i.source_id IN (SELECT id FROM main.feed_subscriptions WHERE group_name = ?
      UNION SELECT id FROM feed.feed_sources WHERE group_name = ?)`
      : 'i.source_id IN (SELECT id FROM feed.feed_sources WHERE group_name = ?)');
    params.push(...(host.localSubscriptions ? [options.groupName, options.groupName] : [options.groupName]));
  }
  const query = options.query?.trim().toLowerCase();
  if (query) {
    where.push('(instr(lower(i.title), ?) > 0 OR instr(lower(i.content), ?) > 0)');
    params.push(query, query);
  }
  const keepIds = [...new Set(options.keepIds ?? [])];
  const filter = FEED_ITEM_FILTER_SQL[options.filter ?? 'all'];
  if (keepIds.length > 0) {
    where.push(`(${filter} OR i.id IN (${keepIds.map(() => '?').join(', ')}))`);
    params.push(...keepIds);
  } else {
    where.push(filter);
  }
  return {
    params: [...params, limit],
    sql: `SELECT ${FEED_ITEM_SUMMARY_COLUMNS} ${FEED_ITEM_JOINS}
    WHERE ${where.join(' AND ')} ORDER BY i.sort_at DESC, i.id LIMIT ?`
  };
}

/** Newest first. Requires the feed sidecar attached to the library connection. */
export function listFeedItems(sqlite: DatabaseMigrationTarget, options: FeedItemListQuery = {}) {
  const { params, sql } = feedItemListSql(options);
  return (sqlite.prepare(sql).all(...params) as FeedItemRow[]).map(toFeedItemSummary);
}

export interface FeedSearchCandidate {
  content: string;
  fetchedAt: string;
  id: string;
  publishedAt: string | null;
  siteName: string | null;
  sourceId: string;
  title: string;
}

/**
 * Candidate posts for the global search: not ignored and not already saved as a live
 * Topic (the Topic answers for itself), narrowed by one term; callers apply the full query.
 */
export function searchFeedItemCandidates(sqlite: DatabaseMigrationTarget, term: string, limit = 200) {
  const needle = term.trim().toLowerCase();
  if (!needle) return [];
  const rows = sqlite.prepare(`SELECT i.id, i.source_id, i.title, i.site_name, i.published_at, i.fetched_at,
      COALESCE(i.content, '') AS content ${FEED_ITEM_JOINS}
    WHERE ${FEED_ITEM_FILTER_SQL.all} AND (n.id IS NULL OR n.deleted_at IS NOT NULL)
      AND (instr(lower(i.title), ?) > 0 OR instr(lower(i.content), ?) > 0)
    ORDER BY i.sort_at DESC, i.id LIMIT ?`).all(needle, needle, Math.max(1, Math.min(limit, 1000))) as Array<{
    content: string; fetched_at: string; id: string; published_at: string | null; site_name: string | null; source_id: string; title: string;
  }>;
  return rows.map((row): FeedSearchCandidate => ({
    content: row.content, fetchedAt: row.fetched_at, id: row.id, publishedAt: row.published_at,
    siteName: row.site_name, sourceId: row.source_id, title: row.title
  }));
}

export const FEED_ITEM_BY_ID_SQL = `SELECT ${FEED_ITEM_SUMMARY_COLUMNS}, i.content, i.updated_at, i.tags_json, src.site_url AS source_site_url ${FEED_ITEM_JOINS}
  LEFT JOIN feed.feed_sources src ON src.id = i.source_id WHERE i.id = ?`;

function parseFeedTags(json: string | null | undefined) {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((tag): tag is string => typeof tag === 'string' && tag !== '') : [];
  } catch {
    return [];
  }
}

export function toFeedItem(row: FeedItemRow): FeedItem {
  return { ...toFeedItemSummary(row), content: row.content ?? '', siteUrl: row.source_site_url ?? null, tags: parseFeedTags(row.tags_json), updatedAt: row.updated_at ?? row.fetched_at };
}

export function getFeedItem(sqlite: DatabaseMigrationTarget, id: string): FeedItem | null {
  const row = sqlite.prepare(FEED_ITEM_BY_ID_SQL).all(id)[0] as FeedItemRow | undefined;
  return row ? toFeedItem(row) : null;
}

export function countFeedItems(sqlite: DatabaseMigrationTarget, sourceId: string) {
  const row = sqlite.prepare('SELECT COUNT(*) AS count FROM feed.feed_items WHERE source_id = ?').all(sourceId)[0] as { count: number };
  return row.count;
}

/** Unread (not ignored) posts per subscription. */
export const FEED_UNREAD_COUNTS_SQL = `SELECT i.source_id AS source_id, COUNT(*) AS count FROM feed.feed_items i
    LEFT JOIN feed.feed_item_state s ON s.item_id = i.id
    WHERE ${FEED_ITEM_FILTER_SQL.unread} GROUP BY i.source_id`;

/** What the management page shows about one subscription's posts. */
export interface FeedSourceItemStats {
  count: number;
  /** When the newest post was published (its sort time); independent of when the feed was last fetched. */
  latestAt: string | null;
}

/** All posts per subscription, read or not, and when the newest one was published. */
export function countFeedItemsBySource(sqlite: DatabaseMigrationTarget) {
  const rows = sqlite.prepare('SELECT source_id AS source_id, COUNT(*) AS count, MAX(sort_at) AS latest_at FROM feed.feed_items GROUP BY source_id')
    .all() as { count: number; latest_at: string | null; source_id: string }[];
  return Object.fromEntries(rows.map((row) => [row.source_id, { count: row.count, latestAt: row.latest_at }])) as Record<string, FeedSourceItemStats>;
}

export function countUnreadFeedItems(sqlite: DatabaseMigrationTarget) {
  const rows = sqlite.prepare(FEED_UNREAD_COUNTS_SQL).all() as { count: number; source_id: string }[];
  return Object.fromEntries(rows.map((row) => [row.source_id, row.count])) as Record<string, number>;
}

/** Statements behind a read or ignored change; each field keeps its own change time. */
export function feedItemStateWriteSql(field: 'read' | 'ignored') {
  const [column, changedAt] = field === 'read' ? ['is_read', 'read_changed_at'] : ['is_ignored', 'ignored_changed_at'];
  return {
    current: `SELECT ${column} AS value FROM feed.feed_item_state WHERE item_id = ?`,
    exists: 'SELECT 1 FROM feed.feed_items WHERE id = ?',
    upsert: `INSERT INTO feed.feed_item_state (item_id, ${column}, ${changedAt}) VALUES (?, ?, ?)
    ON CONFLICT(item_id) DO UPDATE SET ${column} = excluded.${column}, ${changedAt} = excluded.${changedAt}`
  };
}

/**
 * Sets read or ignored on posts. Each field keeps its own change time, so a read
 * change never touches ignored and the reverse. Returns the posts that changed.
 */
export function setFeedItemState(sqlite: DatabaseMigrationTarget, input: {
  field: 'read' | 'ignored';
  itemIds: readonly string[];
  now?: string;
  value: boolean;
}) {
  const now = input.now ?? new Date().toISOString();
  const value = input.value ? 1 : 0;
  const statements = feedItemStateWriteSql(input.field);
  const current = sqlite.prepare(statements.current);
  const exists = sqlite.prepare(statements.exists);
  const upsert = sqlite.prepare(statements.upsert);
  return sqlite.transaction(() => {
    const changed: string[] = [];
    for (const itemId of new Set(input.itemIds)) {
      if (exists.all(itemId).length === 0) continue;
      const row = current.all(itemId)[0] as { value: number } | undefined;
      if ((row?.value ?? 0) === value) continue;
      upsert.run(itemId, value, now);
      recordFeedSyncChange(sqlite, 'feed_item_state', itemId, now);
      changed.push(itemId);
    }
    return changed;
  })();
}

/** Marks every unread post matching the list query as read; returns those posts so the change can be undone. */
export function markFeedItemsRead(sqlite: DatabaseMigrationTarget, query: Omit<FeedItemListQuery, 'keepIds' | 'limit'>, now?: string) {
  const unread = listFeedItems(sqlite, { ...query, limit: 2000 }).filter((item) => !item.isRead).map((item) => item.id);
  return setFeedItemState(sqlite, { field: 'read', itemIds: unread, value: true, ...(now ? { now } : {}) });
}
