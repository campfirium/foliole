// @vitest-environment node
import { expect, it } from 'vitest';

import { updateFeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';

import { syncCloudFetching } from './cloudFetchingSync.js';
import { buffer, bufferPost, deps, fetcherDeps, subscribe, subscribeOrigin, titles, useCloudFetchingHarness } from './cloudFetchingSync.testSupport.js';
import { refreshFeedSubscription } from './feedFetcher.js';

useCloudFetchingHarness();

it('collects a whole backlog in pages, then only what arrived after the cursor', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  for (let index = 1; index <= 130; index += 1) bufferPost(busy.id, index);

  const first = await syncCloudFetching(deps());
  expect(first).toMatchObject({ error: null, inserted: 130, received: 130, status: 'synced' });
  // More than one fetch keeps (50) and more than one page (100): every post is kept.
  expect(titles(busy.id)).toHaveLength(130);
  expect(buffer.entryRequests).toEqual(['?after=0&limit=100', '?after=100&limit=100']);
  expect(buffer.state).toMatchObject({ backlog: false, cursor: 130, pendingAckSeq: 0 });
  // Each page is confirmed only after its posts are stored; the list goes last.
  expect(buffer.requestLog).toEqual(['status', 'entries', 'ack:100', 'entries', 'ack:130', 'push']);
  expect(buffer.storedAtAck).toEqual([100, 130]);
  expect(buffer.acked).toBe(130);

  bufferPost(busy.id, 131);
  const second = await syncCloudFetching(deps());
  expect(second).toMatchObject({ inserted: 1, received: 1 });
  expect(buffer.entryRequests.at(-1)).toBe('?after=130&limit=100');
  expect(titles(busy.id)).toContain('Post 131');
});

it('skips posts this computer already has, from its own fetch or an earlier collection', async () => {
  const busy = subscribeOrigin('Busy');
  buffer.originItems = [1, 2];
  const fetched = await refreshFeedSubscription(fetcherDeps(), busy.id);
  expect(fetched).toMatchObject({ error: null, inserted: 2 });
  for (const index of [1, 2, 3]) bufferPost(busy.id, index);

  expect(await syncCloudFetching(deps())).toMatchObject({ inserted: 1, received: 3 });
  expect(titles(busy.id)).toEqual(['Post 1', 'Post 2', 'Post 3']);

  // Losing the cursor (e.g. a restored backup) collects everything again without duplicates.
  buffer.state = { ...buffer.state, cursor: 0 };
  expect(await syncCloudFetching(deps())).toMatchObject({ inserted: 0, received: 3 });
  expect(titles(busy.id)).toEqual(['Post 1', 'Post 2', 'Post 3']);
});

it('sends only subscriptions not kept on this computer, once per change, and recovers a stale version', async () => {
  const open = subscribe('https://open.example/feed', 'Open');
  const secret = subscribe('https://private.example/feed?token=abc', 'Private');
  expect(secret.localOnly).toBe(true);
  bufferPost(open.id, 1);
  bufferPost(secret.id, 2);

  expect(await syncCloudFetching(deps())).toMatchObject({ received: 2 });
  expect(buffer.pushes.map((push) => push.subscriptions)).toEqual([[{ id: open.id, url: 'https://open.example/feed' }]]);

  await syncCloudFetching(deps());
  expect(buffer.pushes).toHaveLength(1);

  // The buffer already holds a newer list (buffer.state lost): the push retries above its version.
  buffer.bufferVersion = Date.parse('2030-01-01T00:00:00.000Z');
  updateFeedSubscription(buffer.sqlite, secret.id, { localOnly: false });
  expect(await syncCloudFetching(deps())).toMatchObject({ status: 'synced' });
  expect(buffer.pushes.at(-1)).toMatchObject({ version: buffer.bufferVersion });
  expect(buffer.pushes.at(-1)!.subscriptions.map((entry) => entry.id).sort()).toEqual([open.id, secret.id].sort());
});

it('reports a refused token and keeps the cursor', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  bufferPost(busy.id, 1);
  const failed = await syncCloudFetching(deps('wrong-token-000000000'));
  expect(failed).toMatchObject({ error: 'The buffer refused the token.', inserted: 0, status: 'failed' });
  expect(buffer.state).toMatchObject({ cursor: 0, lastError: 'The buffer refused the token.' });
  expect(titles(busy.id)).toEqual([]);
});
