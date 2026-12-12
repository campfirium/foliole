// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { feedItemListSql } from '../../lib/core/feed/feedItemQueries.js';
import { searchFeedItemsPort } from '../../lib/core/feed/feedPortQueries.js';
import { attachFeedSidecarPort } from '../../lib/core/feed/feedSidecarPort.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  ingestFeedItems, insertFeedSubscription, listFeedItems, removeFeedSubscription, replaceFeedItemWithFullText, searchFeedItemCandidates
} from '../../lib/core/feed/feedStore.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';

import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

let root = '';
let sqlite: import('better-sqlite3').Database;
let sidecarPath = '';

const BODIES = [
  ['Quarterly Report', 'Revenue grew in the third quarter, said "the CFO".'],
  ['周报', '本周完成了搜索索引的重建，速度明显提升。'],
  ['Notes', 'a b c short words only'],
  ['Mixed 标题', 'Hello World with 中文内容 and 100% growth *really*'],
  ['ÉCOLE', 'Élan vital']
] as const;

function post(index: number, title: string, content: string) {
  return { author: null, content, contentKind: 'full' as const, dedupKey: `guid:${index}`, imageUrl: null,
    publishedAt: `2026-12-0${index + 1}T00:00:00.000Z`, summary: null, title, updatedAt: null, url: null, wordCount: 2 };
}

function seed(db: import('better-sqlite3').Database) {
  const source = insertFeedSubscription(db, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  ingestFeedItems(db, { firstFetch: true, items: BODIES.map(([title, content], index) => post(index, title, content)), limit: 50, siteName: null, sourceId: source.id });
  return source;
}

/** The substring rule the list has always had: each term in the title or body, ASCII-lowercased text. */
function expected(terms: string[]) {
  return BODIES.filter(([title, content]) => terms.every((term) => {
    const needle = term.trim().toLowerCase();
    return title.replace(/[A-Z]/g, (c) => c.toLowerCase()).includes(needle) || content.replace(/[A-Z]/g, (c) => c.toLowerCase()).includes(needle);
  })).map(([title]) => title).sort();
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-search-'));
  sqlite = new BetterSqlite3(path.join(root, 'library.db'));
  createFeedTestMainDatabase(sqlite);
  sqlite.exec(`INSERT INTO settings (key, value, updated_at) VALUES ('standalone_device_uuid', '"this-computer"', '2026-12-01T00:00:00.000Z')`);
  sidecarPath = path.join(root, FEED_SIDECAR_FILE_NAME);
  ensureFeedSidecar(sqlite, sidecarPath);
});

afterEach(async () => {
  sqlite.close();
  await fs.rm(root, { force: true, recursive: true });
});

const QUERIES = ['quarter', 'REPORT', 'revenue grew', '"the cfo"', '周报', '搜索索引', '搜索', '索', 'ab', 'a b c', 'hello world', '100%', '*really*', 'ÉCOLE', 'école', 'nothing-here', 'the "cfo'];

it('finds the same posts through the index as the plain substring rule, for every kind of term', () => {
  seed(sqlite);
  for (const query of QUERIES) {
    const found = listFeedItems(sqlite, { query }).map((item) => item.title).sort();
    // Terms the index widens (non-ASCII case folding) are still cut back by the substring check.
    expect(found, query).toEqual(expected([query]));
    expect(searchFeedItemCandidates(sqlite, query).map((row) => row.title).sort(), query).toEqual(expected([query]));
  }
});

it('uses the index for terms of three characters or more, and the substring scan only for shorter ones', () => {
  seed(sqlite);
  const plan = (query: string) => {
    const { params, sql } = feedItemListSql({ query });
    return (sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as { detail: string }[]).map((row) => row.detail).join('\n');
  };
  expect(plan('quarter')).toContain('VIRTUAL TABLE INDEX 0:M');
  expect(plan('搜索索引')).toContain('VIRTUAL TABLE INDEX 0:M');
  expect(plan('ab')).not.toContain('VIRTUAL TABLE INDEX 0:M');
});

it('keeps the index current as posts are fetched again, replaced with full text, and unsubscribed', () => {
  const source = seed(sqlite);
  const [notes] = listFeedItems(sqlite, { query: 'short words' });
  expect(notes).toBeDefined();
  expect(replaceFeedItemWithFullText(sqlite, { content: 'Now it mentions pineapple', itemId: notes!.id, wordCount: 4 })).toBe(true);
  expect(listFeedItems(sqlite, { query: 'pineapple' }).map((item) => item.id)).toEqual([notes!.id]);
  expect(listFeedItems(sqlite, { query: 'short words' })).toEqual([]);
  removeFeedSubscription(sqlite, source.id);
  expect(listFeedItems(sqlite, { query: 'pineapple' })).toEqual([]);
  expect(sqlite.prepare('SELECT COUNT(*) AS n FROM feed.feed_search_map').get()).toEqual({ n: 0 });
});

it('builds the index for posts that exist when a version 6 database upgrades', () => {
  seed(sqlite);
  for (const name of ['ai', 'ad', 'au']) sqlite.exec(`DROP TRIGGER feed.feed_items_search_${name}`);
  sqlite.exec('DROP TABLE feed.feed_search; DROP TABLE feed.feed_search_map; PRAGMA feed.user_version = 6');
  ensureFeedSidecar(sqlite, sidecarPath);
  expect(listFeedItems(sqlite, { query: '搜索索引' }).map((item) => item.title)).toEqual(['周报']);
  expect(sqlite.pragma('feed.user_version', { simple: true })).toBe(7);
});

it('searches through DbPort the same way, with an excerpt around the match', async () => {
  seed(sqlite);
  const port = createBetterSqliteDbPort(sqlite);
  expect((await searchFeedItemsPort(port, ['搜索索引'])).map((hit) => hit.title)).toEqual(['周报']);
  expect((await searchFeedItemsPort(port, ['revenue', 'third quarter'])).map((hit) => hit.title)).toEqual(['Quarterly Report']);
  expect((await searchFeedItemsPort(port, ['sh'])).map((hit) => hit.title)).toEqual(['Notes']);
});

it('builds the index when a phone attaches an older Feed database through DbPort', async () => {
  seed(sqlite);
  for (const name of ['ai', 'ad', 'au']) sqlite.exec(`DROP TRIGGER feed.feed_items_search_${name}`);
  sqlite.exec('DROP TABLE feed.feed_search; DROP TABLE feed.feed_search_map; PRAGMA feed.user_version = 6');
  sqlite.exec('DETACH DATABASE feed');
  const phone = new BetterSqlite3(path.join(root, 'phone.db'));
  createFeedTestMainDatabase(phone);
  try {
    const port = createBetterSqliteDbPort(phone);
    await attachFeedSidecarPort(port, path.join(root, 'phone.db'));
    expect((await searchFeedItemsPort(port, ['搜索索引'])).map((hit) => hit.title)).toEqual(['周报']);
    expect((await port.query('PRAGMA feed.user_version'))[0]).toEqual({ user_version: 7 });
  } finally {
    phone.close();
  }
});
