// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { publishCompanionSyncMembershipChanged } from '../sync/companionSyncApplied';
import { currentCompanionRequestSyncDatabaseHost } from '../sync/framed/companionRequestSyncDatabaseHost';

import { subscribeCompanionFeedReceived } from './companionFeedChanges';
import { createSearchLibrary } from './companionSearchSnapshot.testSupport';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('./companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: createCompanionNativeSyncStub };
});

let library: Awaited<ReturnType<typeof createSearchLibrary>>;
beforeEach(async () => { library = await createSearchLibrary(1, 32); });
afterEach(async () => { await library.close(); });

it('announces received subscriptions, posts and read marks, and a changed sync group, but no other sync object', async () => {
  const received = vi.fn();
  const unsubscribe = subscribeCompanionFeedReceived(received);
  const host = await currentCompanionRequestSyncDatabaseHost();
  const apply = (objectType: string) => host.objectApplied!({ objectType, globalId: 'id', workspaceScope: { kind: 'nodes', nodeIds: [] } });
  for (const type of ['feed_source', 'feed_item', 'feed_item_state']) await apply(type);
  expect(received).toHaveBeenCalledTimes(3);
  for (const type of ['node', 'setting', 'feed_item_progress', 'feed_handoff']) await apply(type);
  expect(received).toHaveBeenCalledTimes(3);
  publishCompanionSyncMembershipChanged();
  expect(received).toHaveBeenCalledTimes(4);
  unsubscribe();
});
