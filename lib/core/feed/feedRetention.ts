import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { DEFAULT_FEED_FETCH_SETTINGS, FEED_FETCH_SETTINGS_KEY, normalizeFeedFetchSettings } from './feedSchedule.js';
import { recordFeedSyncChange } from './feedSyncLocalState.js';
import { feedBodyHash } from './feedSyncPayloads.js';
import { countFeedWords } from './sanitizeFeedHtml.js';

/** Posts shortened per transaction, so the write queue is never held for long. */
export const FEED_RETENTION_BATCH = 500;
const PREVIEW_LENGTH = 500;

/** Months after reading before a post's body is shortened (Settings → Feed, fetcher-local). 0 keeps every body. */
export function readFeedRetentionMonths(sqlite: DatabaseMigrationTarget) {
  const row = sqlite.prepare('SELECT value FROM main.settings WHERE key = ?').all(FEED_FETCH_SETTINGS_KEY)[0] as { value: string } | undefined;
  if (!row) return DEFAULT_FEED_FETCH_SETTINGS.retentionMonths;
  try {
    return normalizeFeedFetchSettings(JSON.parse(row.value)).retentionMonths;
  } catch {
    return DEFAULT_FEED_FETCH_SETTINGS.retentionMonths;
  }
}

function previewOf(summary: string | null, content: string) {
  const text = summary?.trim() ? summary.trim() : content;
  return Array.from(text).slice(0, PREVIEW_LENGTH).join('');
}

/**
 * Shortens the bodies of old, read posts of the subscriptions this computer fetches to a preview (the summary, or the
 * first part of the text), and records the change for sync so every device ends up with the same shortened post.
 * Only bodies that can be fetched again are shortened: a post without a web page keeps its body, since the feed was
 * its only copy. The body itself must also be old: a post whose full text was fetched again recently (updated_at)
 * waits a whole period from that moment. The word count follows the preview, so fetching the article again is
 * judged against what the post holds now. The post, its dedup memory, read mark and progress stay, so it never
 * comes back as new. Posts saved as a Topic (live or in the trash) are left alone.
 * Returns how many posts changed; a full batch means more may remain.
 */
export function compactFeedItems(sqlite: DatabaseMigrationTarget, options: { limit?: number; months?: number; now?: string } = {}) {
  const months = options.months ?? readFeedRetentionMonths(sqlite);
  if (months <= 0) return 0;
  const now = options.now ?? new Date().toISOString();
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  const limit = Math.max(1, options.limit ?? FEED_RETENTION_BATCH);
  return sqlite.transaction(() => {
    const rows = sqlite.prepare(`SELECT i.id, i.summary, i.content FROM feed.feed_items i
      JOIN feed.feed_item_state s ON s.item_id = i.id
      WHERE i.compacted_at IS NULL AND s.is_read = 1 AND s.read_changed_at < ? AND i.sort_at < ? AND i.updated_at < ?
        AND length(i.content) > ${PREVIEW_LENGTH * 2}
        AND (i.url LIKE 'http://%' OR i.url LIKE 'https://%')
        AND i.source_id IN (SELECT id FROM main.feed_subscriptions)
        AND NOT EXISTS (SELECT 1 FROM main.nodes n WHERE n.id = i.topic_node_id)
      ORDER BY i.sort_at LIMIT ?`).all(cutoff.toISOString(), cutoff.toISOString(), cutoff.toISOString(), limit) as
      { content: string; id: string; summary: string | null }[];
    const update = sqlite.prepare(`UPDATE feed.feed_items SET content = ?, content_kind = 'summary', word_count = ?,
      body_hash = ?, updated_at = ?, compacted_at = ? WHERE id = ?`);
    for (const row of rows) {
      const preview = previewOf(row.summary, row.content);
      update.run(preview, countFeedWords(preview), feedBodyHash(preview), now, now, row.id);
      recordFeedSyncChange(sqlite, 'feed_item', row.id, now);
    }
    return rows.length;
  })();
}

/** Runs batches until nothing eligible is left. Each batch is its own short database section. */
export async function compactFeedItemsInBatches(withDatabase: <T>(run: (sqlite: DatabaseMigrationTarget) => T) => Promise<T>) {
  let total = 0;
  for (;;) {
    const changed = await withDatabase((sqlite) => compactFeedItems(sqlite));
    total += changed;
    if (changed < FEED_RETENTION_BATCH) return total;
  }
}
