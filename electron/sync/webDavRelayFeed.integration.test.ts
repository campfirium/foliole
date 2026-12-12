// @vitest-environment node
import path from 'node:path';

import { expect, it } from 'vitest';

import {
  readFeedItemScrollRatio,
  readFeedItemScrollRatioPort,
  saveFeedItemProgress,
  saveFeedItemProgressPort
} from '../../lib/core/feed/feedItemProgress.js';
import { compactFeedItems } from '../../lib/core/feed/feedRetention.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import { ingestFeedItems, insertFeedSubscription, setFeedItemsRead } from '../../lib/core/feed/feedStore.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import type { RestorePeer } from '../database/requestSyncRestoreRecovery.testSupport.js';

import { stats, withRelayPeers } from './webDavRelayBodyRound.testSupport.js';
import { runWebDavTestLanRound } from './webDavRelayLan.testSupport.js';

/** Each peer gets its own Feed database (the two test libraries share a folder). */
function attachFeed(peer: RestorePeer) {
  ensureFeedSidecar(peer.sqlite, path.join(peer.root, `${peer.id}-feed.db`));
}

function feedRows(peer: RestorePeer) {
  return {
    items: peer.sqlite.prepare('SELECT id, source_id, title, content, body_hash FROM feed.feed_items ORDER BY title').all(),
    sources: peer.sqlite.prepare('SELECT id, title, url_fingerprint, fetcher_device_key FROM feed.feed_sources').all(),
    states: peer.sqlite.prepare('SELECT item_id, is_read FROM feed.feed_item_state').all()
  };
}

it('carries Feed posts with their bodies and read state through the WebDAV relay, and LAN then has nothing left to send', async () => {
  await withRelayPeers(async ({ source, target, sync }) => {
    attachFeed(source);
    attachFeed(target);
    const subscription = insertFeedSubscription(source.sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
    const [first] = ingestFeedItems(source.sqlite, { firstFetch: true, siteName: 'Example', sourceId: subscription.id, items: [1, 2].map((index) => ({
      author: null, content: `Relayed body ${index} ${'x'.repeat(2000)}`, contentKind: 'full' as const, dedupKey: `guid:${index}`, imageUrl: null,
      publishedAt: `2026-11-0${index}T00:00:00.000Z`, summary: null, title: `Post ${index}`, updatedAt: null, url: null, wordCount: 3
    })) });

    const published = stats();
    expect(await sync(source, published)).toMatchObject({ published: 1 });
    expect(published.requests.PUT).toBe(1);
    // One packet: the subscription projection and both posts.
    expect(await sync(target)).toMatchObject({ applied: 3 });
    const received = feedRows(target);
    expect(received.items).toEqual(feedRows(source).items);
    expect(received.items).toHaveLength(2);
    expect(received.sources).toEqual(feedRows(source).sources);

    // The phone marks a post read and records reading progress via DbPort; both come back without overwriting each other.
    setFeedItemsRead(target.sqlite, { itemIds: [first!], value: true });
    expect(await saveFeedItemProgressPort(createBetterSqliteDbPort(target.sqlite), {
      itemId: first!, opened: true, scrollRatio: 0.65
    }, '2026-12-10T01:00:00.000Z')).toBe(true);
    expect(await sync(target)).toMatchObject({ published: 1 });
    await sync(source);
    expect(feedRows(source).states).toEqual([{ is_read: 1, item_id: first }]);
    expect(readFeedItemScrollRatio(source.sqlite, first!)).toBeCloseTo(0.65, 4);

    // Desktop reads further; the phone reads back the updated ratio after sync.
    expect(saveFeedItemProgress(source.sqlite, { itemId: first!, scrollRatio: 0.85 }, '2026-12-10T02:00:00.000Z')).toBe(true);
    await sync(source);
    await sync(target);
    expect(await readFeedItemScrollRatioPort(createBetterSqliteDbPort(target.sqlite), first!)).toBeCloseTo(0.85, 4);
    // Echoes settle: within a couple of rounds neither side has anything left to publish.
    const rounds = [];
    for (let round = 0; round < 3; round++) rounds.push([await sync(source), await sync(target)]);
    expect(rounds.at(-1)).toEqual([expect.objectContaining({ published: 0 }), expect.objectContaining({ published: 0 })]);
    expect(await runWebDavTestLanRound(source, target)).toMatchObject({ complete: true, transferred: 0 });
  });
});

it('carries a shortened post to another device, which then holds the same preview and compacted mark', async () => {
  await withRelayPeers(async ({ source, target, sync }) => {
    attachFeed(source);
    attachFeed(target);
    const subscription = insertFeedSubscription(source.sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
    const [id] = ingestFeedItems(source.sqlite, { firstFetch: true, now: '2025-01-02T00:00:00.000Z', siteName: 'Example', sourceId: subscription.id, items: [{
      author: null, content: `Old body ${'x'.repeat(3000)}`, contentKind: 'full' as const, dedupKey: 'guid:old', imageUrl: null,
      publishedAt: '2025-01-01T00:00:00.000Z', summary: null, title: 'Old post', updatedAt: null, url: 'https://example.com/old', wordCount: 3
    }] });
    await sync(source);
    await sync(target);
    expect(feedRows(target).items).toEqual(feedRows(source).items);

    setFeedItemsRead(source.sqlite, { itemIds: [id!], value: true, now: '2025-02-01T00:00:00.000Z' });
    expect(compactFeedItems(source.sqlite, { now: '2026-12-12T00:00:00.000Z' })).toBe(1);
    await sync(source);
    await sync(target);
    const received = feedRows(target);
    expect(received.items).toEqual(feedRows(source).items);
    expect((received.items[0] as { content: string }).content.length).toBeLessThanOrEqual(500);
    expect(target.sqlite.prepare('SELECT compacted_at FROM feed.feed_items WHERE id = ?').get(id)).toEqual({ compacted_at: '2026-12-12T00:00:00.000Z' });
  });
});
