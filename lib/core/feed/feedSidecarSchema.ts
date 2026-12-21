import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { retireFeedIgnore } from './feedIgnoreRetirement.js';
import { feedBodyHash } from './feedSyncPayloads.js';
import { feedTopicNodeIdFor } from './feedTopicId.js';

export const FEED_SIDECAR_FILE_NAME = 'foliole-feed.db';
export const FEED_SIDECAR_SCHEMA_NAME = 'feed';
export const FEED_SIDECAR_SCHEMA_VERSION = 9;
/** Newest version reached by statements alone; v6 rewrites state rows and their sync records. */
export const FEED_SIDECAR_STATEMENTS_VERSION = 5;

/**
 * Feed articles live in their own attached database: kept (a read post's body is shortened to a preview after the
 * retention period, see feedRetention.ts; the post itself stays), never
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

/**
 * v3: what other devices need. Subscriptions arrive as display-only projections
 * (no address), a post carries its body hash and dedup key so a computer taking
 * over fetching knows what it has seen, and reading progress gets its own table.
 */
export const FEED_SIDECAR_SCHEMA_V3 = [
  'ALTER TABLE feed.feed_items ADD COLUMN body_hash TEXT',
  'ALTER TABLE feed.feed_items ADD COLUMN dedup_key TEXT',
  `CREATE TABLE IF NOT EXISTS feed.feed_sources (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    site_url TEXT,
    group_name TEXT,
    url_fingerprint TEXT NOT NULL,
    fetcher_device_key TEXT,
    fetcher_device_name TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS feed.feed_item_progress (
    item_id TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS feed.feed_handoffs (
    source_id TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL
  ) WITHOUT ROWID`
];

/** v4: the feed's own category labels, a JSON array kept only when the feed had some. Older posts stay NULL. */
export const FEED_SIDECAR_SCHEMA_V4 = ['ALTER TABLE feed.feed_items ADD COLUMN tags_json TEXT'];

/**
 * v5: the site icon of a subscription (a small data: URI), fetched once by the computer that fetches the feed
 * and carried to the others with the subscription. `icon_checked_at` is fetcher-local and never synced.
 */
export const FEED_SIDECAR_SCHEMA_V5 = [
  'ALTER TABLE feed.feed_sources ADD COLUMN icon_data TEXT',
  'ALTER TABLE feed.feed_sources ADD COLUMN icon_checked_at TEXT'
];

/**
 * v7: a trigram full-text index over post titles and bodies, so the Feed search narrows to a few candidates instead of
 * scanning every body. The index holds no text of its own (contentless); the map ties its numeric rows to post ids.
 * Triggers keep it current for every write path (fetch, sync apply, full text, delete, unsubscribe).
 * A change of tokenizer or shape is a new version that drops these objects and rebuilds them.
 */
export const FEED_SIDECAR_SCHEMA_V7 = [
  `CREATE TABLE IF NOT EXISTS feed.feed_search_map (
    row_id INTEGER PRIMARY KEY,
    item_id TEXT NOT NULL UNIQUE
  )`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS feed.feed_search USING fts5(
    title, content, content = '', contentless_delete = 1, tokenize = 'trigram')`,
  `CREATE TRIGGER IF NOT EXISTS feed.feed_items_search_ai AFTER INSERT ON feed_items BEGIN
    INSERT OR IGNORE INTO feed_search_map (item_id) VALUES (NEW.id);
    INSERT INTO feed_search (rowid, title, content)
      SELECT row_id, NEW.title, NEW.content FROM feed_search_map WHERE item_id = NEW.id;
  END`,
  `CREATE TRIGGER IF NOT EXISTS feed.feed_items_search_ad AFTER DELETE ON feed_items BEGIN
    DELETE FROM feed_search WHERE rowid = (SELECT row_id FROM feed_search_map WHERE item_id = OLD.id);
    DELETE FROM feed_search_map WHERE item_id = OLD.id;
  END`,
  `CREATE TRIGGER IF NOT EXISTS feed.feed_items_search_au AFTER UPDATE OF title, content ON feed_items BEGIN
    DELETE FROM feed_search WHERE rowid = (SELECT row_id FROM feed_search_map WHERE item_id = NEW.id);
    INSERT INTO feed_search (rowid, title, content)
      SELECT row_id, NEW.title, NEW.content FROM feed_search_map WHERE item_id = NEW.id;
  END`
];

/** Indexes the posts that exist when the index is first created. Run after the v7 statements, in the same transaction. */
export const FEED_SEARCH_INDEX_BACKFILL = [
  'INSERT OR IGNORE INTO feed.feed_search_map (item_id) SELECT id FROM feed.feed_items',
  `INSERT INTO feed.feed_search (rowid, title, content)
    SELECT m.row_id, i.title, i.content FROM feed.feed_items i JOIN feed.feed_search_map m ON m.item_id = i.id`
];

/**
 * v8: when a post's body was shortened to a preview by retention (see feedRetention.ts). Part of the post's sync
 * payload only while set, so posts that were never compacted keep their record hashes.
 */
export const FEED_SIDECAR_SCHEMA_V8 = ['ALTER TABLE feed.feed_items ADD COLUMN compacted_at TEXT'];

/** v9: list indexes ordered like the list query, ties by id included, so a page is read off the index without sorting. */
export const FEED_SIDECAR_SCHEMA_V9 = [
  'DROP INDEX IF EXISTS feed.idx_feed_items_sort',
  'DROP INDEX IF EXISTS feed.idx_feed_items_source_sort',
  'CREATE INDEX feed.idx_feed_items_sort ON feed_items (sort_at DESC, id DESC)',
  'CREATE INDEX feed.idx_feed_items_source_sort ON feed_items (source_id, sort_at DESC, id DESC)'
];

/** Statements that bring an attached Feed database from `version` to the current schema, without the data backfills. */
export function feedSidecarUpgradeStatements(version: number) {
  return [
    ...(version < 1 ? FEED_SIDECAR_SCHEMA_V1 : []),
    ...(version < 2 ? FEED_SIDECAR_SCHEMA_V2 : []),
    ...(version < 3 ? FEED_SIDECAR_SCHEMA_V3 : []),
    ...(version < 4 ? FEED_SIDECAR_SCHEMA_V4 : []),
    ...(version < 5 ? FEED_SIDECAR_SCHEMA_V5 : [])
  ];
}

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
  if (version < FEED_SIDECAR_STATEMENTS_VERSION) sqlite.transaction(() => {
    if (version < 1) for (const statement of FEED_SIDECAR_SCHEMA_V1) sqlite.exec(statement);
    if (version < 2) {
      for (const statement of FEED_SIDECAR_SCHEMA_V2) sqlite.exec(statement);
      backfillTopicNodeIds(sqlite);
    }
    if (version < 3) {
      for (const statement of FEED_SIDECAR_SCHEMA_V3) sqlite.exec(statement);
      backfillBodyHashesAndDedupKeys(sqlite);
    }
    if (version < 4) for (const statement of FEED_SIDECAR_SCHEMA_V4) sqlite.exec(statement);
    if (version < 5) for (const statement of FEED_SIDECAR_SCHEMA_V5) sqlite.exec(statement);
    sqlite.pragma(`${FEED_SIDECAR_SCHEMA_NAME}.user_version = ${FEED_SIDECAR_STATEMENTS_VERSION}`);
  })();
  // Safe to repeat, and the version moves only after both database files have committed.
  if (version < 6) retireFeedIgnore(sqlite);
  if (version < 7) sqlite.transaction(() => {
    for (const statement of FEED_SIDECAR_SCHEMA_V7) sqlite.exec(statement);
    for (const statement of FEED_SEARCH_INDEX_BACKFILL) sqlite.exec(statement);
    sqlite.pragma(`${FEED_SIDECAR_SCHEMA_NAME}.user_version = 7`);
  })();
  if (version < 8) sqlite.transaction(() => {
    const hasColumn = (sqlite.prepare('PRAGMA feed.table_info(feed_items)').all() as { name: string }[]).some((column) => column.name === 'compacted_at');
    if (!hasColumn) for (const statement of FEED_SIDECAR_SCHEMA_V8) sqlite.exec(statement);
    sqlite.pragma(`${FEED_SIDECAR_SCHEMA_NAME}.user_version = 8`);
  })();
  if (version < 9) sqlite.transaction(() => {
    for (const statement of FEED_SIDECAR_SCHEMA_V9) sqlite.exec(statement);
    sqlite.pragma(`${FEED_SIDECAR_SCHEMA_NAME}.user_version = ${FEED_SIDECAR_SCHEMA_VERSION}`);
  })();
}

function backfillTopicNodeIds(sqlite: DatabaseMigrationTarget) {
  const rows = sqlite.prepare('SELECT id FROM feed.feed_items WHERE topic_node_id IS NULL').all() as { id: string }[];
  const update = sqlite.prepare('UPDATE feed.feed_items SET topic_node_id = ? WHERE id = ?');
  for (const row of rows) update.run(feedTopicNodeIdFor(row.id), row.id);
}

function backfillBodyHashesAndDedupKeys(sqlite: DatabaseMigrationTarget) {
  const rows = sqlite.prepare('SELECT id, content FROM feed.feed_items WHERE body_hash IS NULL').all() as { content: string; id: string }[];
  const update = sqlite.prepare('UPDATE feed.feed_items SET body_hash = ? WHERE id = ?');
  for (const row of rows) update.run(feedBodyHash(row.content), row.id);
  sqlite.prepare(`UPDATE feed.feed_items SET dedup_key = (SELECT dedup_key FROM feed.feed_item_dedup d
    WHERE d.source_id = feed_items.source_id AND d.item_id = feed_items.id) WHERE dedup_key IS NULL`).run();
}
