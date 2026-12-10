// @vitest-environment node
import { gzipSync } from 'node:zlib';

import { expect, it } from 'vitest';

import { listOpenFeedGaps } from '../../lib/core/feed/feedGaps.js';
import { listFeedItems } from '../../lib/core/feed/feedStore.js';
import { removeFeedSubscription, updateFeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';

import { refreshFeedsAfterCloudFetching, syncCloudFetching } from './cloudFetchingSync.js';
import { buffer, bufferPost, deps, fetcherDeps, subscribe, subscribeOrigin, titles, useCloudFetchingHarness } from './cloudFetchingSync.testSupport.js';
import { refreshFeedSubscription } from './feedFetcher.js';

/** The order of a collection: confirm, collect, then send the list and fetch directly; and what it hands on. */
useCloudFetchingHarness();

it('sends a lost confirmation again before collecting more', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  for (const index of [1, 2]) bufferPost(busy.id, index);
  buffer.failAcks = 1;

  const failed = await syncCloudFetching(deps());
  // The posts are stored; only the confirmation failed, and the list waits.
  expect(failed).toMatchObject({ backlog: false, inserted: 2, status: 'failed' });
  expect(buffer.state).toMatchObject({ cursor: 2, pendingAckSeq: 2 });
  expect(buffer.pushes).toEqual([]);

  buffer.requestLog = [];
  expect(await syncCloudFetching(deps())).toMatchObject({ inserted: 0, status: 'synced' });
  expect(buffer.requestLog).toEqual(['status', 'ack:2', 'entries', 'push']);
  expect(buffer.state.pendingAckSeq).toBe(0);
  expect(buffer.acked).toBe(2);
});

it('collects before sending the list, so a subscription just kept on this computer gets its waiting posts', async () => {
  const moved = subscribe('https://moved.example/feed', 'Moved');
  const removed = subscribe('https://removed.example/feed', 'Removed');
  await syncCloudFetching(deps());
  expect(buffer.pushes.at(-1)!.subscriptions.map((entry) => entry.id).sort()).toEqual([moved.id, removed.id].sort());

  bufferPost(moved.id, 1);
  bufferPost(removed.id, 2);
  updateFeedSubscription(buffer.sqlite, moved.id, { localOnly: true });
  removeFeedSubscription(buffer.sqlite, removed.id);
  buffer.requestLog = [];

  expect(await syncCloudFetching(deps())).toMatchObject({ inserted: 1, received: 2, status: 'synced' });
  expect(titles(moved.id)).toEqual(['Post 1']);
  expect(buffer.requestLog).toEqual(['status', 'entries', 'ack:2', 'push']);
  expect(buffer.pushes.at(-1)!.subscriptions).toEqual([]);
});

it('keeps collecting a backlog before fetching feeds directly or checking them for gaps', async () => {
  const busy = subscribeOrigin('Busy');
  buffer.originItems = [1, 2];
  await refreshFeedSubscription(fetcherDeps(), busy.id);
  // One run takes 50 pages of 2 and leaves two posts; fetching directly (and its gap check) waits for them.
  for (let index = 3; index <= 104; index += 1) bufferPost(busy.id, index);
  buffer.originItems = Array.from({ length: 20 }, (_, offset) => 104 - offset);
  buffer.pageCap = 2;
  buffer.requestLog = [];

  expect(await refreshFeedsAfterCloudFetching(deps(), fetcherDeps(), [busy.id])).toEqual([]);
  expect(buffer.state).toMatchObject({ backlog: true, cursor: 100 });
  expect(buffer.requestLog).not.toContain('origin');
  expect(buffer.requestLog).not.toContain('push');
  expect(buffer.collected).toEqual([]);

  buffer.requestLog = [];
  const results = await refreshFeedsAfterCloudFetching(deps(), fetcherDeps(), [busy.id]);
  expect(results).toMatchObject([{ error: null, inserted: 0, sourceId: busy.id }]);
  expect(buffer.requestLog).toEqual(['status', 'entries', 'ack:102', 'push', 'origin']);
  expect(buffer.state.backlog).toBe(false);
  expect(titles(busy.id)).toHaveLength(104);
  expect(listOpenFeedGaps(buffer.sqlite, '2026-12-08T00:00:00.000Z').has(busy.id)).toBe(false);
});

it('collects before refreshing a single subscription', async () => {
  const busy = subscribeOrigin('Busy');
  const other = subscribe('https://other.example/feed', 'Other');
  bufferPost(other.id, 7);
  buffer.originItems = [1];
  await refreshFeedsAfterCloudFetching(deps(), fetcherDeps(), [busy.id]);
  expect(buffer.requestLog).toEqual(['status', 'entries', 'ack:1', 'push', 'origin']);
  expect(titles(other.id)).toEqual(['Post 7']);
});

it('asks for automatic full text once per subscription, after the whole backlog is in', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  const quiet = subscribe('https://quiet.example/feed', 'Quiet');
  bufferPost(quiet.id, 1);
  for (let index = 2; index <= 103; index += 1) bufferPost(busy.id, index);
  buffer.pageCap = 2;

  expect(await syncCloudFetching(deps())).toMatchObject({ backlog: true });
  expect(buffer.collected).toEqual([]);
  expect(buffer.state.fullTextSourceIds).toEqual([busy.id, quiet.id].sort());

  expect(await syncCloudFetching(deps())).toMatchObject({ backlog: false });
  // Busy got posts in this run (newest first); Quiet only in the earlier one.
  expect(buffer.collected.map(([sourceId]) => sourceId).sort()).toEqual([busy.id, quiet.id].sort());
  const busyIds = buffer.collected.find(([sourceId]) => sourceId === busy.id)![1]!;
  const newest = listFeedItems(buffer.sqlite, { filter: 'all', limit: 3, sourceId: busy.id }).map((item) => item.id);
  expect(busyIds.slice(0, 3)).toEqual(newest);
  expect(buffer.collected.find(([sourceId]) => sourceId === quiet.id)![1]).toBeNull();
  expect(buffer.state.fullTextSourceIds).toEqual([]);
});

it('reports an entry that does not read as a feed instead of skipping it silently', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  buffer.entries.push({ body: gzipSync(Buffer.from('not a feed')).toString('base64'), contentType: 'text/plain', kind: 'snapshot', seq: 1, sourceId: busy.id });
  bufferPost(busy.id, 2);
  expect(await syncCloudFetching(deps())).toMatchObject({ inserted: 1, status: 'synced' });
  expect(buffer.unreadable).toEqual([{ kind: 'snapshot', seq: 1, sourceId: busy.id }]);
  expect(buffer.state.pendingAckSeq).toBe(0);
});
