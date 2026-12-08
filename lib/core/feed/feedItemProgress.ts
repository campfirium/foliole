import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';
import { advanceReadingResume, readReadingResumeOffset } from '../sync/readingResumeState.js';

import { readFeedFetcherIdentity } from './feedSubscriptions.js';
import { recordFeedSyncChange } from './feedSyncLocalState.js';
import { type FeedItemProgressPayload, parseFeedItemProgressPayload, serializeFeedItemProgress } from './feedSyncPayloads.js';

/** Scroll position is kept as a share of the article height, in ten-thousandths. */
export const FEED_PROGRESS_SCALE = 10_000;

function readProgress(sqlite: DatabaseMigrationTarget, itemId: string): FeedItemProgressPayload | null {
  const row = sqlite.prepare('SELECT payload_json FROM feed.feed_item_progress WHERE item_id = ?').all(itemId)[0] as
    { payload_json: string } | undefined;
  return row ? parseFeedItemProgressPayload(row.payload_json) : null;
}

function readBodyHash(sqlite: DatabaseMigrationTarget, itemId: string) {
  const row = sqlite.prepare('SELECT body_hash FROM feed.feed_items WHERE id = ?').all(itemId)[0] as { body_hash: string | null } | undefined;
  return row?.body_hash ?? null;
}

/** Same writer identity as Topic reading positions: this device within this library. */
function readLocalActor(sqlite: DatabaseMigrationTarget) {
  const { deviceKey } = readFeedFetcherIdentity(sqlite);
  const epoch = (sqlite.prepare('SELECT source_epoch FROM main.sync_state_sequence WHERE singleton_id = 1').all()[0] as
    { source_epoch: string } | undefined)?.source_epoch;
  return deviceKey && epoch ? JSON.stringify([deviceKey, epoch]) : null;
}

/** Where to reopen a post, as a share of its height (0–1), or null when it was never scrolled on any device. */
export function readFeedItemScrollRatio(sqlite: DatabaseMigrationTarget, itemId: string): number | null {
  const hash = readBodyHash(sqlite, itemId);
  const progress = readProgress(sqlite, itemId);
  if (!hash || !progress?.resume) return null;
  const offset = readReadingResumeOffset(progress.resume, hash);
  return offset === undefined ? null : offset / FEED_PROGRESS_SCALE;
}

/**
 * Records that a post was opened and, when given, how far it was read. Kept apart
 * from read/ignored state so neither ever overwrites the other on another device.
 */
export function saveFeedItemProgress(sqlite: DatabaseMigrationTarget, input: { itemId: string; opened?: boolean; scrollRatio?: number },
  now = new Date().toISOString()) {
  const hash = readBodyHash(sqlite, input.itemId);
  if (!hash) return false;
  return sqlite.transaction(() => {
    const current = readProgress(sqlite, input.itemId);
    let resume = current?.resume ?? null;
    if (input.scrollRatio !== undefined && Number.isFinite(input.scrollRatio)) {
      const offset = Math.round(Math.min(1, Math.max(0, input.scrollRatio)) * FEED_PROGRESS_SCALE);
      const actor = readLocalActor(sqlite);
      if (actor && readReadingResumeOffset(resume, hash) !== offset) resume = advanceReadingResume(resume, hash, actor, offset);
    }
    const next: FeedItemProgressPayload = {
      item_id: input.itemId,
      last_opened_at: input.opened ? now : current?.last_opened_at ?? null,
      resume
    };
    const payload = serializeFeedItemProgress(next);
    if (current && serializeFeedItemProgress(current) === payload) return false;
    sqlite.prepare(`INSERT INTO feed.feed_item_progress (item_id, payload_json) VALUES (?, ?)
      ON CONFLICT(item_id) DO UPDATE SET payload_json = excluded.payload_json`).run(input.itemId, payload);
    recordFeedSyncChange(sqlite, 'feed_item_progress', input.itemId, now);
    return true;
  })();
}
