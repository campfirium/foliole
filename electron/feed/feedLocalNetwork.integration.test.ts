// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { isFeedUrlLocalOnlyByDefault } from '../../lib/core/feed/cloudFetchingRules.js';
import { type FeedHandoffPayload, processFeedHandoffs, readFeedHandoff } from '../../lib/core/feed/feedHandoff.js';
import { FEED_FETCH_SETTINGS_KEY } from '../../lib/core/feed/feedSchedule.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { getFeedSubscription, insertFeedSubscription } from '../../lib/core/feed/feedStore.js';
import { migrateFeedAllowPrivateNetworkSetting } from '../../lib/core/feed/feedSubscriptionSchema.js';

import { createFeedTestMainDatabase, setFeedTestAllowPrivateNetwork } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

let root = '';
let sqlite: import('better-sqlite3').Database;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-local-network-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  sqlite.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('standalone_device_uuid', '\"this-computer\"', '2026-12-01T00:00:00.000Z')").run();
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
});

afterEach(async () => {
  sqlite.close();
  await fs.rm(root, { force: true, recursive: true });
});

function fetchSettings() {
  const row = sqlite.prepare('SELECT value FROM settings WHERE key = ?').get(FEED_FETCH_SETTINGS_KEY) as { value: string } | undefined;
  return row ? JSON.parse(row.value) as Record<string, unknown> : null;
}

it('keeps a feed on this computer by default by its address alone', () => {
  for (const url of ['http://192.168.1.5/feed', 'http://127.0.0.1:8080/rss', 'http://nas.local/rss', 'http://[::1]/feed',
    'https://example.com/feed?token=abc', 'https://user:pass@example.com/feed']) {
    expect(isFeedUrlLocalOnlyByDefault(url)).toBe(true);
  }
  expect(isFeedUrlLocalOnlyByDefault('https://example.com/feed')).toBe(false);
});

it('turning the global switch on keeps new internet feeds with the cloud and lets only local addresses through', () => {
  setFeedTestAllowPrivateNetwork(sqlite, true);
  const web = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Web' });
  const nas = insertFeedSubscription(sqlite, { feedUrl: 'http://192.168.1.5/feed', siteUrl: null, title: 'NAS' });
  expect(web).toMatchObject({ allowPrivateNetwork: false, localOnly: false });
  expect(nas).toMatchObject({ allowPrivateNetwork: true, localOnly: true });
  setFeedTestAllowPrivateNetwork(sqlite, false);
  expect(getFeedSubscription(sqlite, nas.id)).toMatchObject({ allowPrivateNetwork: false, localOnly: true });
});

it('turns the global switch on when any subscription had allowed the local network, keeping the other settings', () => {
  insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Web' });
  migrateFeedAllowPrivateNetworkSetting(sqlite);
  expect(fetchSettings()).toBeNull();

  const nas = insertFeedSubscription(sqlite, { feedUrl: 'http://192.168.1.5/feed', siteUrl: null, title: 'NAS' });
  sqlite.prepare('UPDATE feed_subscriptions SET allow_private_network = 1 WHERE id = ?').run(nas.id);
  sqlite.prepare(`INSERT INTO settings (key, value, updated_at) VALUES (?, ?, '2026-12-01T00:00:00.000Z')`)
    .run(FEED_FETCH_SETTINGS_KEY, JSON.stringify({ intervalMinutes: 60, refreshOnLaunch: false }));
  migrateFeedAllowPrivateNetworkSetting(sqlite);
  expect(fetchSettings()).toEqual({ allowPrivateNetwork: true, enabled: true, intervalMinutes: 60, refreshOnLaunch: false, retentionMonths: 12 });
  expect(getFeedSubscription(sqlite, nas.id)!.allowPrivateNetwork).toBe(true);
});

it('hands a subscription over without a per-subscription local-network flag', () => {
  const nas = insertFeedSubscription(sqlite, { feedUrl: 'http://192.168.1.5/feed', siteUrl: null, title: 'NAS' });
  const request: FeedHandoffPayload = {
    config: null, requested_at: '2026-12-01T00:00:00.000Z', requester_key: 'other-computer', requester_name: 'Other', source_id: nas.id, state: 'requested'
  };
  sqlite.prepare('INSERT INTO feed.feed_handoffs (source_id, payload_json) VALUES (?, ?)').run(nas.id, JSON.stringify(request));
  expect(processFeedHandoffs(sqlite)).toBe(true);
  const offered = readFeedHandoff(sqlite, nas.id)!;
  expect(offered.state).toBe('offered');
  expect(offered.config).not.toHaveProperty('allow_private_network');
  expect(offered.config).toMatchObject({ feed_url: 'http://192.168.1.5/feed', local_only: true });
});
