import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { isFeedUrlLocalOnlyByDefault } from './cloudFetchingRules.js';
import { removeFeedGaps } from './feedGaps.js';
import { findFeedSubscriptionByUrl, getFeedSubscription, projectFeedSource, readFeedFetcherIdentity } from './feedSubscriptions.js';
import { recordFeedSyncChange } from './feedSyncLocalState.js';

/**
 * Moving fetching between computers, one subscription at a time, keeping its id
 * so posts, read state and progress stay attached:
 * 1. the new computer writes `requested`;
 * 2. the fetching computer answers `offered` with its configuration and stops fetching;
 * 3. the new computer takes the configuration, becomes the fetcher and removes the handoff.
 */
export interface FeedHandoffConfig {
  auto_full_text?: boolean;
  etag: string | null;
  feed_url: string;
  group_name: string | null;
  last_modified: string | null;
  local_only?: boolean;
  refresh_interval_minutes: number | null;
  site_url: string | null;
  title: string;
}

export interface FeedHandoffPayload {
  config: FeedHandoffConfig | null;
  requested_at: string;
  requester_key: string;
  requester_name: string | null;
  source_id: string;
  state: 'offered' | 'requested';
}

function writeHandoff(sqlite: DatabaseMigrationTarget, payload: FeedHandoffPayload, now: string) {
  sqlite.prepare(`INSERT INTO feed.feed_handoffs (source_id, payload_json) VALUES (?, ?)
    ON CONFLICT(source_id) DO UPDATE SET payload_json = excluded.payload_json`).run(payload.source_id, JSON.stringify(payload));
  recordFeedSyncChange(sqlite, 'feed_handoff', payload.source_id, now);
}

function readHandoffs(sqlite: DatabaseMigrationTarget) {
  return (sqlite.prepare('SELECT payload_json FROM feed.feed_handoffs').all() as { payload_json: string }[])
    .map((row) => JSON.parse(row.payload_json) as FeedHandoffPayload);
}

export function readFeedHandoff(sqlite: DatabaseMigrationTarget, sourceId: string) {
  const row = sqlite.prepare('SELECT payload_json FROM feed.feed_handoffs WHERE source_id = ?').all(sourceId)[0] as
    { payload_json: string } | undefined;
  return row ? JSON.parse(row.payload_json) as FeedHandoffPayload : null;
}

/** Asks the computer fetching `sourceId` to hand it over to this one. */
export function requestFeedHandoff(sqlite: DatabaseMigrationTarget, sourceId: string, now = new Date().toISOString()) {
  const me = readFeedFetcherIdentity(sqlite);
  if (!me.deviceKey) throw new Error('This computer has no device identity yet.');
  if (getFeedSubscription(sqlite, sourceId)) throw new Error('This computer already fetches this subscription.');
  const source = sqlite.prepare('SELECT id FROM feed.feed_sources WHERE id = ?').all(sourceId)[0];
  if (!source) throw new Error('Subscription not found.');
  sqlite.transaction(() => writeHandoff(sqlite, {
    config: null, requested_at: now, requester_key: me.deviceKey!, requester_name: me.deviceName, source_id: sourceId, state: 'requested'
  }, now))();
}

function listTakeoverCandidateIds(sqlite: DatabaseMigrationTarget, myKey: string, fetcherDeviceKey?: string) {
  const hasDevices = sqlite.prepare("SELECT 1 FROM main.sqlite_master WHERE type = 'table' AND name = 'sync_group_devices'").all().length > 0;
  const activeFilter = hasDevices
    ? `AND EXISTS (SELECT 1 FROM main.sync_group_devices d WHERE d.device_identity_key = s.fetcher_device_key AND d.state = 'active')`
    : '';
  const whereDevice = fetcherDeviceKey ? 'AND s.fetcher_device_key = ?' : '';
  const params = fetcherDeviceKey ? [myKey, fetcherDeviceKey] : [myKey];
  return (sqlite.prepare(`SELECT s.id FROM feed.feed_sources s
    WHERE NOT EXISTS (SELECT 1 FROM main.feed_subscriptions l WHERE l.id = s.id)
      AND (s.fetcher_device_key IS NULL OR s.fetcher_device_key != ?)
      ${whereDevice} ${activeFilter}
    ORDER BY s.id`).all(...params) as { id: string }[]).map((row) => row.id);
}

/**
 * Asks the fetching computer(s) to hand over every active remote subscription at once,
 * keeping each subscription's id so posts, state and reading positions stay attached.
 */
export function requestFeedHandoffAll(
  sqlite: DatabaseMigrationTarget,
  input: { fetcherDeviceKey?: string } = {},
  now = new Date().toISOString()
) {
  const me = readFeedFetcherIdentity(sqlite);
  if (!me.deviceKey) throw new Error('This computer has no device identity yet.');
  const ids = listTakeoverCandidateIds(sqlite, me.deviceKey, input.fetcherDeviceKey);
  if (ids.length === 0) throw new Error('No active remote subscriptions to take over.');
  let requested = 0;
  sqlite.transaction(() => {
    for (const sourceId of ids) {
      const existing = readFeedHandoff(sqlite, sourceId);
      if (existing && existing.requester_key === me.deviceKey) continue;
      writeHandoff(sqlite, {
        config: null, requested_at: now, requester_key: me.deviceKey!, requester_name: me.deviceName, source_id: sourceId, state: 'requested'
      }, now);
      requested += 1;
    }
  })();
  return requested;
}

/**
 * Advances every handoff this computer takes part in. Runs after handoffs arrive
 * by sync and at startup. Returns whether this computer's subscriptions changed.
 */
export function processFeedHandoffs(sqlite: DatabaseMigrationTarget, now = new Date().toISOString()) {
  const me = readFeedFetcherIdentity(sqlite);
  if (!me.deviceKey) return false;
  let changed = false;
  sqlite.transaction(() => {
    for (const handoff of readHandoffs(sqlite)) {
      const local = getFeedSubscription(sqlite, handoff.source_id);
      if (handoff.state === 'requested' && local && handoff.requester_key !== me.deviceKey) {
        writeHandoff(sqlite, { ...handoff, state: 'offered', config: {
          auto_full_text: local.autoFullText, etag: local.etag, feed_url: local.feedUrl,
          group_name: local.groupName, last_modified: local.lastModified, local_only: local.localOnly,
          refresh_interval_minutes: local.refreshIntervalMinutes, site_url: local.siteUrl, title: local.title
        } }, now);
        // Only the configuration leaves: posts, state and the projection stay until the new fetcher claims it.
        sqlite.prepare('DELETE FROM main.feed_subscriptions WHERE id = ?').run(handoff.source_id);
        removeFeedGaps(sqlite, handoff.source_id);
        changed = true;
      } else if (handoff.state === 'offered' && handoff.config && handoff.requester_key === me.deviceKey) {
        // Subscribed here meanwhile under another id: keep that one rather than fetching twice.
        if (!local && !findFeedSubscriptionByUrl(sqlite, handoff.config.feed_url)) {
          const config = handoff.config;
          sqlite.prepare(`INSERT INTO main.feed_subscriptions (id, feed_url, site_url, title, group_name,
              refresh_interval_minutes, auto_full_text, local_only, etag, last_modified, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(handoff.source_id, config.feed_url, config.site_url, config.title,
            config.group_name, config.refresh_interval_minutes, config.auto_full_text === true ? 1 : 0,
            (config.local_only ?? isFeedUrlLocalOnlyByDefault(config.feed_url)) ? 1 : 0, config.etag,
            config.last_modified, now, now);
          projectFeedSource(sqlite, handoff.source_id, now, me);
          changed = true;
        }
        sqlite.prepare('DELETE FROM feed.feed_handoffs WHERE source_id = ?').run(handoff.source_id);
        recordFeedSyncChange(sqlite, 'feed_handoff', handoff.source_id, now);
      }
    }
  })();
  return changed;
}
