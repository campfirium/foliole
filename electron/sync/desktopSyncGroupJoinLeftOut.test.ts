import { expect, it, vi } from 'vitest';

const GROUP = { group_id: 'group-1', local_device_identity_key: 'local', devices: [] };
const ADOPTION = { endpointUrl: 'http://provider', groupId: 'group-1', libraryEpoch: 'epoch', providerDeviceId: 'provider',
  providerDeviceName: 'Mac', providerPlatform: 'macOS' };
const state = vi.hoisted(() => ({ adoption: null as object | null, afterRound: null as object | null, unsynced: [] as object[] }));

vi.mock('../../lib/core/sync/syncGroupLocalAdoption.js', () => ({ loadSyncGroupLocalAdoption: async () => state.adoption }));
vi.mock('../../lib/core/sync/syncUnsyncedItems.js', () => ({
  loadPeerSyncUnsyncedItems: async (_db: unknown, peer: string) => peer === 'provider' ? state.unsynced : []
}));
vi.mock('../database/betterSqliteDbPort.js', () => ({ createBetterSqliteDbPort: () => ({}) }));
vi.mock('../database/connection.js', () => ({ openDatabaseConnection: () => ({}),
  runWithDatabaseConnectionOwner: async (run: () => unknown) => run() }));
vi.mock('../database/syncGroupStore.js', () => ({ loadDesktopSyncGroup: () => GROUP }));
vi.mock('./desktopSyncCoordinator.js', () => ({ runDesktopSyncCoordinator: async () => {
  state.adoption = state.afterRound;
  return { status: 'pending' };
} }));
vi.mock('./desktopSyncGroupJoinCommit.js', () => ({ commitDesktopSyncGroupJoin: vi.fn() }));
vi.mock('./desktopSyncGroupJoinReadwise.js', () => ({ applyDesktopReadwiseRekey: vi.fn() }));
vi.mock('./desktopSyncGroupJoinState.js', () => ({ loadDesktopSyncGroupJoinState: () => ({ candidates: [], pending: null }),
  saveDesktopSyncGroupPendingJoin: vi.fn() }));
vi.mock('./desktopSyncGroupMemberState.js', () => ({ exchangeDesktopSyncGroupMemberState: vi.fn() }));
vi.mock('./desktopSyncGroupOverviewNotifier.js', () => ({ notifyDesktopSyncGroupOverviewChanged: vi.fn() }));
vi.mock('./desktopSyncGroupRoutes.js', () => ({ loadDesktopSyncGroupRoutes: () => [], saveDesktopSyncGroupRoute: vi.fn() }));
vi.mock('./preserveDesktopGroupRestore.js', () => ({ preserveDesktopLibraryBeforeMerge: vi.fn() }));

import { completeDesktopSyncGroupJoin } from './desktopSyncGroupJoin.js';

it.each([
  { name: 'joins when the library arrived except for listed items', afterRound: null, unsynced: [{}], joined: true },
  { name: 'stays incomplete while the library is still being received', afterRound: ADOPTION, unsynced: [{}], joined: false },
  { name: 'stays incomplete when nothing listed explains the pending round', afterRound: null, unsynced: [], joined: false }
])('$name', async ({ afterRound, unsynced, joined }) => {
  Object.assign(state, { adoption: ADOPTION, afterRound, unsynced });
  const join = completeDesktopSyncGroupJoin();
  if (joined) await expect(join).resolves.toBe(GROUP);
  else await expect(join).rejects.toThrow('sync_group_sync_incomplete');
});
