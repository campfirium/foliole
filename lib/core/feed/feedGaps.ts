import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import type { NormalizedFeedItem } from './normalizeFeedItem.js';

/**
 * Gaps the fetching computer could not close between two fetches of a
 * subscription: posts may have slid out of the feed in between. Fetcher-local (main library, never synced), like the
 * subscription configuration.
 */
export const FEED_GAP_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS feed_gap_events (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL,
    detected_at TEXT NOT NULL,
    gap_from TEXT,
    gap_to TEXT,
    recovered_count INTEGER NOT NULL DEFAULT 0,
    dismissed INTEGER NOT NULL DEFAULT 0
  )`,
  'CREATE INDEX IF NOT EXISTS idx_feed_gap_events_source ON feed_gap_events (source_id, detected_at)'
];

export function migrateFeedGapEvents(sqlite: DatabaseMigrationTarget) {
  for (const statement of FEED_GAP_SCHEMA) sqlite.exec(statement);
}

/** Unfilled gaps are kept, and summed up on the management page, for this many days. */
export const FEED_GAP_RETENTION_DAYS = 30;

export interface FeedGapNotice {
  id: string;
  detectedAt: string;
  /** Newest known post before the gap, when dated. */
  gapFrom: string | null;
  /** Oldest post of the fetch that found the gap, when dated. */
  gapTo: string | null;
  recoveredCount: number;
  /** Gaps left open for this subscription in the last 30 days, this one included. */
  recentCount: number;
}

export interface FeedGapCandidate {
  gapFrom: string | null;
  gapTo: string | null;
}

export interface DetectedFeedGap extends FeedGapCandidate {
  /** Only more new posts than one fetch keeps: the far end is still a known post. */
  reachesKnown: boolean;
}

/**
 * The post a fetch reaches furthest back with: the last one in feed order,
 * read newest first. Feeds listed oldest first (most dated neighbours rise)
 * are turned around. Order rather than the oldest date, so a pinned old post
 * at the top cannot stand in for the end of the list.
 */
function oldestFeedItem(items: NormalizedFeedItem[]) {
  let rising = 0;
  let falling = 0;
  for (let index = 1; index < items.length; index += 1) {
    const before = items[index - 1]!.publishedAt;
    const after = items[index]!.publishedAt;
    if (!before || !after || before === after) continue;
    if (after > before) rising += 1;
    else falling += 1;
  }
  return rising > falling ? items[0]! : items[items.length - 1]!;
}

/**
 * Whether a fetch skipped past posts, judged before its posts are stored: the
 * subscription already has known posts, the fetch carries at least two, and the
 * one at the far end of the list is unknown. More new posts
 * than one fetch keeps (`limit`) also counts: the overflow is dropped. A
 * single-post feed cannot tell. Requires the feed sidecar.
 */
export function detectFeedGap(sqlite: DatabaseMigrationTarget, sourceId: string, items: NormalizedFeedItem[], limit?: number): DetectedFeedGap | null {
  const unique = [...new Map(items.map((item) => [item.dedupKey, item])).values()];
  if (unique.length < 2) return null;
  const known = sqlite.prepare('SELECT 1 FROM feed.feed_item_dedup WHERE source_id = ? LIMIT 1').all(sourceId).length > 0;
  if (!known) return null;
  const seen = sqlite.prepare('SELECT 1 FROM feed.feed_item_dedup WHERE source_id = ? AND dedup_key = ?');
  const isKnown = (item: NormalizedFeedItem) => seen.all(sourceId, item.dedupKey).length > 0;
  const overflow = limit !== undefined && unique.filter((item) => !isKnown(item)).length > limit;
  const reachesKnown = isKnown(oldestFeedItem(unique));
  if (!overflow && reachesKnown) return null;
  const newestKnown = sqlite.prepare('SELECT MAX(published_at) AS at FROM feed.feed_items WHERE source_id = ?')
    .all(sourceId)[0] as { at: string | null } | undefined;
  return { gapFrom: newestKnown?.at ?? null, gapTo: earliestFeedItemDate(unique), reachesKnown };
}

/** The earliest publication date among posts, when any is dated. */
export function earliestFeedItemDate(items: NormalizedFeedItem[]) {
  return items.map((item) => item.publishedAt).filter((at): at is string => !!at).sort()[0] ?? null;
}

/** Whether any of these posts was stored or seen for the subscription before. Requires the feed sidecar. */
export function hasKnownFeedItem(sqlite: DatabaseMigrationTarget, sourceId: string, items: NormalizedFeedItem[]) {
  const seen = sqlite.prepare('SELECT 1 FROM feed.feed_item_dedup WHERE source_id = ? AND dedup_key = ?');
  return items.some((item) => seen.all(sourceId, item.dedupKey).length > 0);
}

/** Records a gap that paging back did not close; `recoveredCount` posts were still brought back. */
export function recordFeedGap(sqlite: DatabaseMigrationTarget, input: FeedGapCandidate & {
  now: string;
  recoveredCount?: number;
  sourceId: string;
}) {
  const id = crypto.randomUUID();
  sqlite.prepare(`INSERT INTO main.feed_gap_events (id, source_id, detected_at, gap_from, gap_to, recovered_count)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run(id, input.sourceId, input.now, input.gapFrom, input.gapTo, input.recoveredCount ?? 0);
  const cutoff = new Date(Date.parse(input.now) - FEED_GAP_RETENTION_DAYS * 86_400_000).toISOString();
  sqlite.prepare('DELETE FROM main.feed_gap_events WHERE detected_at < ?').run(cutoff);
  return id;
}

/** The person has seen the subscription's open gaps; they stop showing. */
export function dismissFeedGaps(sqlite: DatabaseMigrationTarget, sourceId: string) {
  sqlite.prepare('UPDATE main.feed_gap_events SET dismissed = 1 WHERE source_id = ?').run(sourceId);
}

export function removeFeedGaps(sqlite: DatabaseMigrationTarget, sourceId: string) {
  sqlite.prepare('DELETE FROM main.feed_gap_events WHERE source_id = ?').run(sourceId);
}

interface GapRow {
  id: string;
  source_id: string;
  detected_at: string;
  gap_from: string | null;
  gap_to: string | null;
  recovered_count: number;
}

/**
 * The newest gap of each subscription not yet dismissed, with how many gaps
 * that subscription had in the last 30 days (dismissed ones count too).
 */
export function listOpenFeedGaps(sqlite: DatabaseMigrationTarget, now = new Date().toISOString()) {
  const cutoff = new Date(Date.parse(now) - FEED_GAP_RETENTION_DAYS * 86_400_000).toISOString();
  const counts = new Map((sqlite.prepare(`SELECT source_id, COUNT(*) AS n FROM main.feed_gap_events
    WHERE detected_at >= ? GROUP BY source_id`).all(cutoff) as { n: number; source_id: string }[])
    .map((row) => [row.source_id, row.n]));
  const rows = sqlite.prepare(`SELECT id, source_id, detected_at, gap_from, gap_to, recovered_count
    FROM main.feed_gap_events WHERE dismissed = 0 AND detected_at >= ? ORDER BY detected_at DESC, id`).all(cutoff) as GapRow[];
  const bySource = new Map<string, FeedGapNotice>();
  for (const row of rows) {
    if (bySource.has(row.source_id)) continue;
    bySource.set(row.source_id, {
      detectedAt: row.detected_at, gapFrom: row.gap_from, gapTo: row.gap_to, id: row.id,
      recentCount: counts.get(row.source_id) ?? 1, recoveredCount: row.recovered_count
    });
  }
  return bySource;
}
