import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { feedTopicNodeIdFor } from './feedTopicId.js';

export const FEED_SIDECAR_FILE_NAME = 'foliole-feed.db';
export const FEED_SIDECAR_SCHEMA_NAME = 'feed';
export const FEED_SIDECAR_SCHEMA_VERSION = 2;

/**
 * Feed articles live in their own attached database: kept indefinitely, never
 * part of library backups (SQLite backup copies only the main schema).
 */
const FEED_SIDECAR_SCHEMA_V1 = [
  `CREATE TABLE IF NOT EXISTS feed.feed_items (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL,
    url TEXT,
    title TEXT NOT NULL,
    author TEXT,
    site_name TEXT,
    published_at TEXT,
    summary TEXT,
    image_url TEXT,
    content TEXT NOT NULL,
    content_kind TEXT NOT NULL CHECK (content_kind IN ('summary', 'full')),
    word_count INTEGER NOT NULL DEFAULT 0,
    fetched_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sort_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS feed.idx_feed_items_sort ON feed_items (sort_at DESC, id)',
  'CREATE INDEX IF NOT EXISTS feed.idx_feed_items_source_sort ON feed_items (source_id, sort_at DESC, id)',
  // Ingest-only dedup memory; rows survive item deletion so old posts never return.
  `CREATE TABLE IF NOT EXISTS feed.feed_item_dedup (
    source_id TEXT NOT NULL,
    dedup_key TEXT NOT NULL,
    item_id TEXT NOT NULL,
    PRIMARY KEY (source_id, dedup_key)
  ) WITHOUT ROWID`
];

/**
 * v2: read and ignored state (each field with its own change time, so one never
 * overwrites the other), and the derived id of the Topic a saved post becomes.
 */
const FEED_SIDECAR_SCHEMA_V2 = [
  'ALTER TABLE feed.feed_items ADD COLUMN topic_node_id TEXT',
  'CREATE INDEX IF NOT EXISTS feed.idx_feed_items_topic ON feed_items (topic_node_id)',
  `CREATE TABLE IF NOT EXISTS feed.feed_item_state (
    item_id TEXT PRIMARY KEY,
    is_read INTEGER NOT NULL DEFAULT 0,
    read_changed_at TEXT,
    is_ignored INTEGER NOT NULL DEFAULT 0,
    ignored_changed_at TEXT
  ) WITHOUT ROWID`
];

function isAttached(sqlite: DatabaseMigrationTarget) {
  const rows = sqlite.prepare('PRAGMA database_list').all() as { name?: unknown }[];
  return rows.some((row) => row.name === FEED_SIDECAR_SCHEMA_NAME);
}

/** Attaches `foliole-feed.db` on first Feed use and brings its schema up to date. */
export function ensureFeedSidecar(sqlite: DatabaseMigrationTarget, sidecarPath: string) {
  if (!isAttached(sqlite)) {
    sqlite.prepare(`ATTACH DATABASE ? AS ${FEED_SIDECAR_SCHEMA_NAME}`).run(sidecarPath);
    sqlite.pragma(`${FEED_SIDECAR_SCHEMA_NAME}.journal_mode = WAL`);
  }
  const version = Number(sqlite.pragma(`${FEED_SIDECAR_SCHEMA_NAME}.user_version`, { simple: true }) ?? 0);
  if (version > FEED_SIDECAR_SCHEMA_VERSION) {
    throw new Error(`Feed database schema ${version} is newer than supported.`);
  }
  if (version === FEED_SIDECAR_SCHEMA_VERSION) return;
  sqlite.transaction(() => {
    if (version < 1) for (const statement of FEED_SIDECAR_SCHEMA_V1) sqlite.exec(statement);
    if (version < 2) {
      for (const statement of FEED_SIDECAR_SCHEMA_V2) sqlite.exec(statement);
      backfillTopicNodeIds(sqlite);
    }
    sqlite.pragma(`${FEED_SIDECAR_SCHEMA_NAME}.user_version = ${FEED_SIDECAR_SCHEMA_VERSION}`);
  })();
}

function backfillTopicNodeIds(sqlite: DatabaseMigrationTarget) {
  const rows = sqlite.prepare('SELECT id FROM feed.feed_items WHERE topic_node_id IS NULL').all() as { id: string }[];
  const update = sqlite.prepare('UPDATE feed.feed_items SET topic_node_id = ? WHERE id = ?');
  for (const row of rows) update.run(feedTopicNodeIdFor(row.id), row.id);
}
