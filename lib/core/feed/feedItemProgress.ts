import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';
import type { DbPort } from '../sync/dbPort.js';
import { advanceReadingResume, readReadingResumeOffset } from '../sync/readingResumeState.js';

import { readFeedFetcherIdentity } from './feedSubscriptions.js';
import { recordFeedSyncChange, recordFeedSyncChangePort } from './feedSyncLocalState.js';
import { type FeedItemProgressPayload, parseFeedItemProgressPayload, serializeFeedItemProgress } from './feedSyncPayloads.js';

/** Scroll position is kept as a share of the article height, in ten-thousandths. */
export const FEED_PROGRESS_SCALE = 10_000;

export interface FeedProgressWriteInput {
  itemId: string;
  opened?: boolean;
  scrollRatio?: number;
}

export function computeFeedScrollRatio(metrics: { clientHeight: number; scrollHeight: number; scrollTop: number }) {
  const range = metrics.scrollHeight - metrics.clientHeight;
  return range > 0 ? Math.min(1, Math.max(0, metrics.scrollTop / range)) : 0;
}

function computeNextFeedProgress(
  current: FeedItemProgressPayload | null,
  hash: string,
  actor: string | null,
  input: FeedProgressWriteInput,
  now: string
): string | null {
  let resume = current?.resume ?? null;
  if (input.scrollRatio !== undefined && Number.isFinite(input.scrollRatio)) {
    const offset = Math.round(Math.min(1, Math.max(0, input.scrollRatio)) * FEED_PROGRESS_SCALE);
    if (actor && readReadingResumeOffset(resume, hash) !== offset) resume = advanceReadingResume(resume, hash, actor, offset);
  }
  const next: FeedItemProgressPayload = {
    item_id: input.itemId,
    last_opened_at: input.opened ? now : current?.last_opened_at ?? null,
    resume
  };
  const payload = serializeFeedItemProgress(next);
  return current && serializeFeedItemProgress(current) === payload ? null : payload;
}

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
export function saveFeedItemProgress(sqlite: DatabaseMigrationTarget, input: FeedProgressWriteInput,
  now = new Date().toISOString()) {
  const hash = readBodyHash(sqlite, input.itemId);
  if (!hash) return false;
  return sqlite.transaction(() => {
    const payload = computeNextFeedProgress(readProgress(sqlite, input.itemId), hash, readLocalActor(sqlite), input, now);
    if (!payload) return false;
    sqlite.prepare(`INSERT INTO feed.feed_item_progress (item_id, payload_json) VALUES (?, ?)
      ON CONFLICT(item_id) DO UPDATE SET payload_json = excluded.payload_json`).run(input.itemId, payload);
    recordFeedSyncChange(sqlite, 'feed_item_progress', input.itemId, now);
    return true;
  })();
}

async function hasMainTablePort(db: DbPort, name: string) {
  return (await db.query("SELECT 1 AS present FROM main.sqlite_master WHERE type = 'table' AND name = ?", [name])).length > 0;
}

async function readLocalActorPort(db: DbPort) {
  if (!(await hasMainTablePort(db, 'sync_state_sequence'))) return null;
  const [seq] = await db.query<{ source_epoch: string }>('SELECT source_epoch FROM main.sync_state_sequence WHERE singleton_id = 1');
  if (!seq?.source_epoch) return null;
  let deviceKey: string | null = null;
  if (await hasMainTablePort(db, 'sync_group_local_state')) {
    const [member] = await db.query<{ local_device_identity_key: string | null }>(
      "SELECT local_device_identity_key FROM main.sync_group_local_state WHERE singleton_id = 1 AND state = 'active'");
    deviceKey = member?.local_device_identity_key ?? null;
  }
  if (!deviceKey && await hasMainTablePort(db, 'settings')) {
    const [standalone] = await db.query<{ value: string }>("SELECT value FROM main.settings WHERE key = 'standalone_device_uuid'");
    if (standalone) {
      try {
        const parsed: unknown = JSON.parse(standalone.value);
        if (typeof parsed === 'string' && parsed) deviceKey = parsed;
      } catch {
        deviceKey = null;
      }
    }
  }
  return deviceKey ? JSON.stringify([deviceKey, seq.source_epoch]) : null;
}

/** Async DbPort equivalent of `readFeedItemScrollRatio`, used by the phones. */
export async function readFeedItemScrollRatioPort(db: DbPort, itemId: string): Promise<number | null> {
  const [item] = await db.query<{ body_hash: string | null }>('SELECT body_hash FROM feed.feed_items WHERE id = ?', [itemId]);
  if (!item?.body_hash) return null;
  const [row] = await db.query<{ payload_json: string }>('SELECT payload_json FROM feed.feed_item_progress WHERE item_id = ?', [itemId]);
  const progress = row ? parseFeedItemProgressPayload(row.payload_json) : null;
  if (!progress?.resume) return null;
  const offset = readReadingResumeOffset(progress.resume, item.body_hash);
  return offset === undefined ? null : offset / FEED_PROGRESS_SCALE;
}

/** Async DbPort equivalent of `saveFeedItemProgress`, used by the phones so progress syncs back to desktop. */
export async function saveFeedItemProgressPort(db: DbPort, input: FeedProgressWriteInput, now = new Date().toISOString()) {
  const [item] = await db.query<{ body_hash: string | null }>('SELECT body_hash FROM feed.feed_items WHERE id = ?', [input.itemId]);
  if (!item?.body_hash) return false;
  const hash = item.body_hash;
  return db.transaction(async (tx) => {
    const [row] = await tx.query<{ payload_json: string }>('SELECT payload_json FROM feed.feed_item_progress WHERE item_id = ?', [input.itemId]);
    const current = row ? parseFeedItemProgressPayload(row.payload_json) : null;
    const payload = computeNextFeedProgress(current, hash, await readLocalActorPort(tx), input, now);
    if (!payload) return false;
    await tx.run(`INSERT INTO feed.feed_item_progress (item_id, payload_json) VALUES (?, ?)
      ON CONFLICT(item_id) DO UPDATE SET payload_json = excluded.payload_json`, [input.itemId, payload]);
    await recordFeedSyncChangePort(tx, 'feed_item_progress', input.itemId, now);
    return true;
  });
}
