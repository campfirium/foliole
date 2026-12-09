import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import type { NormalizedFeedItem } from './normalizeFeedItem.js';
import { recordFeedSyncChange } from './feedSyncLocalState.js';

/**
 * Fills the author list and category labels that posts stored before they were kept still
 * lack, from a fresh copy of the same feed. Only posts the feed still lists can be matched
 * (by their dedup key); nothing is overwritten except an author that is just the first of
 * the now-longer list. Returns the ids of the posts that changed.
 */
export function backfillFeedItemMetadata(sqlite: DatabaseMigrationTarget, input: {
  items: NormalizedFeedItem[];
  now?: string;
  sourceId: string;
}) {
  const now = input.now ?? new Date().toISOString();
  const find = sqlite.prepare(`SELECT i.id, i.author, i.tags_json FROM feed.feed_item_dedup d
    JOIN feed.feed_items i ON i.id = d.item_id WHERE d.source_id = ? AND d.dedup_key = ?`);
  const update = sqlite.prepare('UPDATE feed.feed_items SET author = ?, tags_json = ? WHERE id = ?');
  return sqlite.transaction(() => {
    const changed: string[] = [];
    for (const item of input.items) {
      const row = find.all(input.sourceId, item.dedupKey)[0] as { author: string | null; id: string; tags_json: string | null } | undefined;
      if (!row) continue;
      const tagsJson = row.tags_json ?? (item.categories?.length ? JSON.stringify(item.categories) : null);
      const author = item.author && item.author !== row.author && (!row.author || item.author.startsWith(`${row.author}, `))
        ? item.author
        : row.author;
      if (tagsJson === row.tags_json && author === row.author) continue;
      update.run(author, tagsJson, row.id);
      recordFeedSyncChange(sqlite, 'feed_item', row.id, now);
      changed.push(row.id);
    }
    return changed;
  })();
}
