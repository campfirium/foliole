// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { setFeedItemsReadPort } from '../../lib/core/feed/feedPortQueries.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { ingestFeedItems, insertFeedSubscription, setFeedItemsRead } from '../../lib/core/feed/feedStore.js';
import type { DbPort } from '../../lib/core/sync/dbPort.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';

import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

const NOW = '2026-12-10T00:00:00.000Z';
let root = '';
let sqlite: import('better-sqlite3').Database;
let twin: import('better-sqlite3').Database;

function post(index: number) {
  return { author: null, content: `Body ${index}`, contentKind: 'full' as const, dedupKey: `guid:${index}`, imageUrl: null,
    publishedAt: null, summary: null, title: `Post ${index}`, updatedAt: null, url: null, wordCount: 2 };
}

async function openSeeded(name: string, count: number) {
  const db = new BetterSqlite3(path.join(root, `${name}.db`));
  createFeedTestMainDatabase(db);
  db.exec(`INSERT INTO settings (key, value, updated_at) VALUES ('standalone_device_uuid', '"this-computer"', '2026-12-01T00:00:00.000Z')`);
  ensureFeedSidecar(db, path.join(root, `${name}-${FEED_SIDECAR_FILE_NAME}`));
  const source = insertFeedSubscription(db, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  // Ids are random, so both databases receive the same ids by rewriting them afterwards.
  ingestFeedItems(db, { firstFetch: true, items: Array.from({ length: count }, (_, index) => post(index)), limit: count, siteName: null, sourceId: source.id });
  return db;
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-read-marks-'));
});

afterEach(async () => {
  sqlite.close();
  twin.close();
  await fs.rm(root, { force: true, recursive: true });
});

function counting(port: DbPort, counter: { statements: number }): DbPort {
  return {
    query: (sql, params) => { counter.statements += 1; return port.query(sql, params); },
    run: (sql, params) => { counter.statements += 1; return port.run(sql, params); },
    transaction: (execute) => port.transaction((tx) => execute(counting(tx, counter)))
  };
}

it('marks many posts read through DbPort in a fixed number of statements, with the same records as the desktop write', async () => {
  const count = 60;
  sqlite = await openSeeded('phone', count);
  twin = await openSeeded('desktop', count);
  const ids = (sqlite.prepare('SELECT id FROM feed.feed_items ORDER BY dedup_key').all() as { id: string }[]).map((row) => row.id);
  // Align the desktop twin's ids with the phone database so the two records can be compared row by row.
  const twinIds = (twin.prepare('SELECT id FROM feed.feed_items ORDER BY dedup_key').all() as { id: string }[]).map((row) => row.id);
  twin.pragma('foreign_keys = OFF');
  twin.exec('DELETE FROM sync_object_state');
  twinIds.forEach((id, index) => twin.prepare('UPDATE feed.feed_items SET id = ? WHERE id = ?').run(ids[index], id));
  sqlite.exec('DELETE FROM sync_object_state');

  const counter = { statements: 0 };
  const changed = await setFeedItemsReadPort(counting(createBetterSqliteDbPort(sqlite), counter), { itemIds: ids, now: NOW, value: true });
  setFeedItemsRead(twin, { itemIds: ids, now: NOW, value: true });

  expect(changed).toEqual(ids);
  const dump = (db: import('better-sqlite3').Database) => ({
    marks: db.prepare('SELECT item_id, is_read, read_changed_at FROM feed.feed_item_state ORDER BY item_id').all(),
    records: db.prepare(`SELECT object_type, object_id, content_hash, updated_at, deleted_at FROM sync_object_state
      WHERE object_type = 'feed_item_state' ORDER BY object_id`).all()
  });
  expect(dump(sqlite)).toEqual(dump(twin));
  expect(dump(sqlite).records).toHaveLength(count);
  // One bridge call per statement on phones: marks and sync records are written set-based, so the count does not grow with the posts.
  expect(counter.statements).toBeLessThanOrEqual(12);
  const sequences = (sqlite.prepare(`SELECT state_seq FROM sync_object_state WHERE object_type = 'feed_item_state' ORDER BY state_seq`)
    .all() as { state_seq: number }[]).map((row) => row.state_seq);
  expect(new Set(sequences).size).toBe(count);
  expect((sqlite.prepare('SELECT high_water FROM sync_state_sequence').get() as { high_water: number }).high_water).toBe(Math.max(...sequences));
  // Marking the same posts again changes nothing and reads them in chunks only.
  const again = { statements: 0 };
  expect(await setFeedItemsReadPort(counting(createBetterSqliteDbPort(sqlite), again), { itemIds: ids, now: NOW, value: true })).toEqual([]);
  expect(again.statements).toBeLessThanOrEqual(4);
});
