// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { FEED_LIST_PAGE_SIZE, feedItemListSql, type FeedItemListQuery } from '../../lib/core/feed/feedItemQueries.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { listFeedItems } from '../../lib/core/feed/feedStore.js';

import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

let root = '';
let sqlite: import('better-sqlite3').Database;

/** Posts `post-0000` up to `post-1199`, newer by number, two to each minute so ties fall to the id. */
function seed() {
  const insert = sqlite.prepare(`INSERT INTO feed.feed_items (id, source_id, title, content, content_kind, fetched_at, updated_at, sort_at)
    VALUES (?, ?, ?, '', 'full', ?, ?, ?)`);
  sqlite.transaction(() => {
    for (let index = 0; index < 1200; index += 1) {
      const id = `post-${String(index).padStart(4, '0')}`;
      const at = new Date(Date.UTC(2025, 0, 1) + Math.floor(index / 2) * 60_000).toISOString();
      insert.run(id, index % 2 ? 'odd' : 'even', id, at, at, at);
    }
  })();
}

function plan(query: FeedItemListQuery) {
  const { params, sql } = feedItemListSql(query);
  return (sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as { detail: string }[]).map((row) => row.detail).join('\n');
}

function expectIndexOrder() {
  for (const order of ['desc', 'asc'] as const) {
    for (const filter of ['all', 'unread'] as const) {
      expect(plan({ filter, order })).toContain('idx_feed_items_sort');
      expect(plan({ filter, order, sourceId: 'odd' })).toContain('idx_feed_items_source_sort');
      for (const query of [{ filter, order }, { filter, order, sourceId: 'odd' }, { after: 'post-0600', filter, order }]) {
        expect(plan(query)).not.toContain('TEMP B-TREE');
      }
    }
  }
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-list-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
});

afterEach(async () => {
  sqlite.close();
  await fs.rm(root, { recursive: true, force: true });
});

it('reads list pages off the index in either direction, without sorting', () => {
  seed();
  expectIndexOrder();
});

it('reorders the list indexes of a version 8 database', () => {
  seed();
  sqlite.exec(`DROP INDEX feed.idx_feed_items_sort; DROP INDEX feed.idx_feed_items_source_sort;
    CREATE INDEX feed.idx_feed_items_sort ON feed_items (sort_at DESC, id);
    CREATE INDEX feed.idx_feed_items_source_sort ON feed_items (source_id, sort_at DESC, id);
    PRAGMA feed.user_version = 8`);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
  expect(sqlite.pragma('feed.user_version', { simple: true })).toBe(9);
  expectIndexOrder();
});

it('reads by whole pages as far as a post asked for, in the order and scope shown', () => {
  seed();
  const length = (query: FeedItemListQuery) => listFeedItems(sqlite, query).length;
  const newest = listFeedItems(sqlite, { limit: 1200 }).map((item) => item.id);
  expect(length({ through: newest[0]! })).toBe(FEED_LIST_PAGE_SIZE);
  expect(length({ through: newest[499]! })).toBe(500);
  expect(length({ through: newest[500]! })).toBe(1000);
  expect(listFeedItems(sqlite, { through: newest[500]! })[500]!.id).toBe(newest[500]);
  expect(length({ through: newest[1199]! })).toBe(1200);
  expect(length({ order: 'asc', through: newest[0]! })).toBe(1200);
  // The post's place counts in the scope listed: 300th of one feed is on its first page.
  expect(length({ sourceId: 'odd', through: newest[599]! })).toBe(500);
  expect(length({ filter: 'unread', keepIds: [newest[700]!], through: newest[700]! })).toBe(1000);
  expect(length({ through: 'gone' })).toBe(500);
  // Pages already loaded past the post are kept.
  expect(length({ limit: 1100, through: newest[500]! })).toBe(1100);
});
