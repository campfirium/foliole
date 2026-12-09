// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { backfillFeedItemMetadata } from '../../lib/core/feed/feedMetadataBackfill.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { ingestFeedItems, insertFeedSubscription } from '../../lib/core/feed/feedStore.js';
import type { NormalizedFeedItem } from '../../lib/core/feed/normalizeFeedItem.js';

import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

let root = '';
let sqlite: import('better-sqlite3').Database;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-backfill-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
});

afterEach(async () => {
  sqlite.close();
  await fs.rm(root, { force: true, recursive: true });
});

function post(index: number, extra: Partial<NormalizedFeedItem> = {}): NormalizedFeedItem {
  return { author: 'Ada', content: `Body ${index}`, contentKind: 'full', dedupKey: `guid:${index}`, imageUrl: null,
    publishedAt: `2026-11-0${index}T00:00:00.000Z`, summary: null, title: `Post ${index}`, updatedAt: null, url: null, wordCount: 2, ...extra };
}

it('fills labels and the longer author list of posts stored earlier, and nothing else', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const [second, first] = ingestFeedItems(sqlite, { firstFetch: true, items: [post(1), post(2, { author: 'Zed' })], siteName: null, sourceId: source.id });
  sqlite.prepare("UPDATE feed.feed_items SET title = 'Kept' WHERE id = ?").run(first);
  const changed = backfillFeedItemMetadata(sqlite, { items: [
    post(1, { author: 'Ada, Bo', categories: ['news'] }), // earlier post gains a co-author and a label
    post(2, { author: 'Someone else' }), // an unrelated author is never overwritten
    post(3, { categories: ['gone'] }) // not stored: skipped
  ], sourceId: source.id });
  expect(changed).toEqual([first]);
  const rows = sqlite.prepare('SELECT id, author, tags_json, title FROM feed.feed_items ORDER BY id').all() as Array<{ author: string; id: string; tags_json: string | null; title: string }>;
  expect(rows.find((row) => row.id === first)).toMatchObject({ author: 'Ada, Bo', tags_json: '["news"]', title: 'Kept' });
  expect(rows.find((row) => row.id === second)).toMatchObject({ author: 'Zed', tags_json: null });
  // A second pass has nothing left to change.
  expect(backfillFeedItemMetadata(sqlite, { items: [post(1, { author: 'Ada, Bo', categories: ['news'] })], sourceId: source.id })).toEqual([]);
});
