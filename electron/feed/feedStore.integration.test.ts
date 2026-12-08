// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  FEED_FIRST_FETCH_LIMIT,
  getFeedItem,
  ingestFeedItems,
  insertFeedSubscription,
  listFeedItems,
  listFeedSubscriptions
} from '../../lib/core/feed/feedStore.js';
import { migrateFeedSubscriptions } from '../../lib/core/feed/feedSubscriptionSchema.js';
import type { NormalizedFeedItem } from '../../lib/core/feed/normalizeFeedItem.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

let root = '';
let sqlite: import('better-sqlite3').Database;

function item(index: number): NormalizedFeedItem {
  const day = String(1 + (index % 28)).padStart(2, '0');
  const month = String(1 + Math.floor(index / 28)).padStart(2, '0');
  return {
    dedupKey: `guid:post-${index}`,
    url: `https://example.com/${index}`,
    title: `Post ${index}`,
    author: null,
    publishedAt: `2025-${month}-${day}T00:00:00.000Z`,
    updatedAt: null,
    summary: `Summary ${index}`,
    imageUrl: null,
    content: `Body ${index}`,
    contentKind: 'full',
    wordCount: 2
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-store-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  migrateFeedSubscriptions(sqlite);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
});

afterEach(async () => {
  sqlite.close();
  await fs.rm(root, { recursive: true, force: true });
});

it('keeps only the newest 20 posts of a new subscription and never revives older ones', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const all = Array.from({ length: 30 }, (_, index) => item(index));
  const first = ingestFeedItems(sqlite, { firstFetch: true, items: all, siteName: 'Example', sourceId: source.id });
  expect(first).toHaveLength(FEED_FIRST_FETCH_LIMIT);
  const titles = listFeedItems(sqlite).map((entry) => entry.title);
  expect(titles[0]).toBe('Post 29');
  expect(titles).not.toContain('Post 9');

  // Same feed again plus one new post: only the new post arrives.
  const second = ingestFeedItems(sqlite, { firstFetch: false, items: [...all, item(30)], siteName: 'Example', sourceId: source.id });
  expect(second).toHaveLength(1);
  expect(getFeedItem(sqlite, second[0]!)).toMatchObject({ title: 'Post 30', content: 'Body 30', siteName: 'Example' });
});

it('dedups within a subscription only, and within one batch', () => {
  const a = insertFeedSubscription(sqlite, { feedUrl: 'https://a.example/feed', siteUrl: null, title: 'A' });
  const b = insertFeedSubscription(sqlite, { feedUrl: 'https://b.example/feed', siteUrl: null, title: 'B' });
  expect(ingestFeedItems(sqlite, { firstFetch: false, items: [item(1), item(1)], siteName: null, sourceId: a.id })).toHaveLength(1);
  expect(ingestFeedItems(sqlite, { firstFetch: false, items: [item(1)], siteName: null, sourceId: b.id })).toHaveLength(1);
  expect(listFeedSubscriptions(sqlite).map((source) => source.title)).toEqual(['A', 'B']);
});

it('keeps subscriptions in library backups but leaves feed articles out', async () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  ingestFeedItems(sqlite, { firstFetch: true, items: [item(1)], siteName: null, sourceId: source.id });
  const backupPath = path.join(root, 'backup.db');
  await sqlite.backup(backupPath);
  const backup = new BetterSqlite3(backupPath, { readonly: true });
  try {
    const tables = (backup.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[])
      .map((row) => row.name);
    expect(tables).toContain('feed_subscriptions');
    expect(tables).not.toContain('feed_items');
    expect(tables).not.toContain('feed_item_dedup');
  } finally {
    backup.close();
  }
});

it('re-attaches an existing sidecar without rebuilding it', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  ingestFeedItems(sqlite, { firstFetch: true, items: [item(1)], siteName: null, sourceId: source.id });
  sqlite.close();
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
  expect(listFeedItems(sqlite)).toHaveLength(1);
});
