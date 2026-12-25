import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { syncDeviceAlias } from '../../lib/platform/syncDeviceAlias.js';

const DEVICE = {
  canonical_library_path: '/library/Data/foliole.db',
  device_anchor: 'a1111111-1111-4111-8111-111111111111',
  group_id: 'group-1',
  identity_key: '[1,"group-1","a1111111-1111-4111-8111-111111111111","/library/Data/foliole.db"]',
  path_flavor: 'posix' as const
};
const PROVIDER_IDENTITY = '[1,"group-1","b2222222-2222-4222-8222-222222222222","/provider/Data/foliole.db"]';
const CANDIDATE = {
  endpoint_url: 'http://provider', group_display_name: 'Studio', group_id: 'group-1',
  group_tag: 'tag-1', provider_device_id: syncDeviceAlias(PROVIDER_IDENTITY),
  provider_device_name: 'Mac', provider_platform: 'macOS'
};
function groupInfo(identity = PROVIDER_IDENTITY, platform = 'macOS') {
  return JSON.stringify({ display_name: 'Studio', group_id: 'group-1',
    provider_device: { device_identity_key: identity, device_name: 'Mac', platform },
    workgroup_key: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' });
}
const JOINED_GROUP = {
  created_at: '2026-08-27T00:00:00.000Z', devices: [], display_name: 'Studio',
  group_id: 'group-1', local_device_identity_key: DEVICE.identity_key
};

const mocks = vi.hoisted(() => ({
  coordinator: vi.fn(async () => {
    if (mocks.ownerDepth !== 0) throw new Error('network sync retained the database owner');
    return { reason: 'initial', status: 'completed' };
  }),
  decrypt: vi.fn(async () => ''),
  existingGroup: null as typeof JOINED_GROUP | null,
  join: vi.fn(() => JOINED_GROUP),
  preserve: vi.fn(async () => undefined),
  ownerDepth: 0,
  requestJson: vi.fn(async (url: string, init?: { body: string }) => {
    void init;
    return url.endsWith('/join-requests')
      ? { expires_at: '2099-08-27T00:02:00.000Z', request_id: 'request-1' }
      : { encrypted_group_info: {}, expires_at: '2099-08-27T00:02:00.000Z', request_id: 'request-1' };
  }),
  route: vi.fn((value) => value),
  removeRoute: vi.fn(),
  savePending: vi.fn(),
  state: { candidates: [] as typeof CANDIDATE[], pending: null as null | Record<string, unknown> }
}));

vi.mock('../database/connection.js', () => ({
  openDatabaseConnection: () => ({ dbPath: '/library/Data/foliole.db', driver: {
    queryOne: () => ({ library_epoch: 'library-epoch-1', proof_revision: 0 }),
    queryAll: () => [],
    transaction: (work: (tx: unknown) => unknown) => work({ execute: () => undefined, queryAll: () => [] })
  } }),
  runWithDatabaseConnectionOwner: async (execute: () => unknown) => {
    mocks.ownerDepth += 1;
    try { return await execute(); }
    finally { mocks.ownerDepth -= 1; }
  }
}));
vi.mock('../database/syncGroupStore.js', () => ({
  joinDesktopSyncGroup: mocks.join, loadDesktopSyncGroup: () => mocks.existingGroup
}));
vi.mock('../database/syncGroupBackupRestore.js', () => ({ publishBackupRestoreEvent: vi.fn() }));
vi.mock('../deviceAnchorStore.js', () => ({
  loadDesktopDeviceIdentity: async () => ({ identity: DEVICE })
}));
vi.mock('./companionLanPayloads.js', () => ({
  resolveDesktopHostName: () => 'Desktop B',
  resolveDesktopPlatformLabel: () => 'macOS'
}));
vi.mock('./desktopSyncCoordinator.js', () => ({ runDesktopSyncCoordinator: mocks.coordinator }));
vi.mock('./desktopSyncGroupHttp.js', () => ({ requestJson: mocks.requestJson }));
vi.mock('./preserveDesktopGroupRestore.js', () => ({ preserveDesktopLibraryBeforeJoin: mocks.preserve }));
vi.mock('./desktopSyncGroupJoinReadwise.js', () => ({
  applyDesktopReadwiseRekey: vi.fn(async () => ({ groupUnconfigured: false }))
}));
vi.mock('./desktopSyncGroupJoinCrypto.js', () => ({
  createDesktopSyncGroupJoinKey: async () => ({ privateKey: 'private', publicKey: 'public' }),
  decryptDesktopSyncGroupJoinInfo: mocks.decrypt
}));
vi.mock('./desktopSyncGroupJoinState.js', () => ({
  loadDesktopSyncGroupJoinState: () => mocks.state,
  saveDesktopSyncGroupPendingJoin: mocks.savePending
}));
vi.mock('./desktopSyncGroupRoutes.js', () => ({
  removeDesktopSyncGroupRoute: mocks.removeRoute,
  saveDesktopSyncGroupRoute: mocks.route
}));

import { resolveDesktopPlatformLabel } from './companionLanPayloads.js';
import {
  completeDesktopSyncGroupJoin,
  requestDesktopSyncGroupJoin
} from './desktopSyncGroupJoin.js';

beforeEach(() => { mocks.decrypt.mockResolvedValue(groupInfo()); });
afterEach(() => {
  vi.clearAllMocks();
  mocks.existingGroup = null;
  mocks.ownerDepth = 0;
  mocks.state = { candidates: [], pending: null };
});

it('requests a Device-scoped join without retired library or authorization metadata', async () => {
  mocks.state.candidates = [CANDIDATE];
  await requestDesktopSyncGroupJoin(CANDIDATE.endpoint_url, 'overwrite', 'en');

  const request = mocks.requestJson.mock.calls[0]![1] as { body: string };
  expect(JSON.parse(request.body)).toEqual({
    contract_version: 1,
    device: {
      canonical_library_path: DEVICE.canonical_library_path,
      device_anchor: DEVICE.device_anchor,
      device_name: 'Desktop B', path_flavor: process.platform === 'win32' ? 'windows' : 'posix',
      platform: resolveDesktopPlatformLabel()
    },
    ephemeral_public_key: 'public', group_id: 'group-1'
  });
  expect(request.body).not.toMatch(/authorization|library_facts|member|timeline/u);
  expect(mocks.savePending).toHaveBeenCalledOnce();
});

it('commits membership before queueing initial convergence', async () => {
  mocks.state.pending = {
    candidate: CANDIDATE, locale: 'en' as const, mode: 'overwrite', key: { privateKey: 'private', publicKey: 'public' },
    request: { endpoint_url: CANDIDATE.endpoint_url, expires_at: '2099-08-27T00:02:00.000Z',
      group_id: 'group-1', request_id: 'request-1', status: 'pending' }
  };
  mocks.existingGroup = JOINED_GROUP;

  const onMembershipCommitted = vi.fn(async () => {
    expect(mocks.coordinator).not.toHaveBeenCalled();
  });
  await completeDesktopSyncGroupJoin({ onMembershipCommitted });

  expect(onMembershipCommitted).toHaveBeenCalledOnce();
  expect(mocks.route).toHaveBeenCalledWith({
    endpoint_url: CANDIDATE.endpoint_url, group_id: 'group-1',
    local_device_id: DEVICE.identity_key, peer_device_id: PROVIDER_IDENTITY,
    peer_device_name: CANDIDATE.provider_device_name, peer_platform: CANDIDATE.provider_platform
  });
  expect(mocks.coordinator).toHaveBeenCalledWith('initial', expect.any(Object));
});

it('keeps the committed membership successful when initial sync fails', async () => {
  mocks.state.pending = {
    candidate: CANDIDATE, locale: 'en' as const, mode: 'overwrite', key: { privateKey: 'private', publicKey: 'public' },
    request: { endpoint_url: CANDIDATE.endpoint_url, expires_at: '2099-08-27T00:02:00.000Z',
      group_id: 'group-1', request_id: 'request-1', status: 'pending' }
  };
  mocks.existingGroup = JOINED_GROUP;
  mocks.coordinator.mockRejectedValueOnce(new Error('initial_sync_failed'));
  const onMembershipCommitted = vi.fn();

  await expect(completeDesktopSyncGroupJoin({ onMembershipCommitted })).resolves.toBe(JOINED_GROUP);
  await vi.waitFor(() => expect(mocks.coordinator).toHaveBeenCalledOnce());

  expect(onMembershipCommitted).toHaveBeenCalledOnce();
  expect(mocks.savePending).toHaveBeenCalledWith(null);
});

it('merges through a phone without dialling it for the first round', async () => {
  const mobile = { ...CANDIDATE, provider_platform: 'android-capacitor' };
  mocks.state.pending = {
    candidate: mobile, locale: 'en' as const, mode: 'merge', key: { privateKey: 'private', publicKey: 'public' },
    request: { endpoint_url: mobile.endpoint_url, expires_at: '2099-08-27T00:02:00.000Z',
      group_id: 'group-1', request_id: 'request-1', status: 'pending' }
  };
  mocks.existingGroup = JOINED_GROUP;
  mocks.decrypt.mockResolvedValue(groupInfo(PROVIDER_IDENTITY, 'android-capacitor'));

  await expect(completeDesktopSyncGroupJoin()).resolves.toBe(JOINED_GROUP);

  expect(mocks.preserve).toHaveBeenCalledOnce();
  expect(mocks.route).toHaveBeenCalledWith(expect.objectContaining({ peer_platform: 'android-capacitor',
    peer_device_id: PROVIDER_IDENTITY }));
  expect(mocks.removeRoute).not.toHaveBeenCalled();
  expect(mocks.coordinator).not.toHaveBeenCalled();
});

it('clears an expired request without contacting or migrating its endpoint', async () => {
  mocks.state.pending = {
    candidate: CANDIDATE, locale: 'en' as const, mode: 'overwrite', key: { privateKey: 'private', publicKey: 'public' },
    request: { endpoint_url: CANDIDATE.endpoint_url, expires_at: '2020-08-27T00:02:00.000Z',
      group_id: 'group-1', request_id: 'request-1', status: 'pending' }
  };

  await expect(completeDesktopSyncGroupJoin()).rejects.toThrow('sync_group_join_request_expired');
  expect(mocks.savePending).toHaveBeenCalledWith(null);
  expect(mocks.requestJson).not.toHaveBeenCalled();
});

it.each(['merge', 'use-group'])('keeps a %s join pending when the library cannot be backed up first', async (mode) => {
  mocks.state.pending = {
    candidate: CANDIDATE, locale: 'en' as const, mode, key: { privateKey: 'private', publicKey: 'public' },
    request: { endpoint_url: CANDIDATE.endpoint_url, expires_at: '2099-08-27T00:02:00.000Z',
      group_id: 'group-1', request_id: 'request-1', status: 'pending' }
  };
  mocks.preserve.mockRejectedValueOnce(new Error('disk_full'));

  await expect(completeDesktopSyncGroupJoin()).rejects.toThrow('disk_full');

  expect(mocks.join).not.toHaveBeenCalled();
  expect(mocks.savePending).not.toHaveBeenCalled();
});

it.each(['merge', 'use-group'])('backs a %s join up once even when the commit has to be retried', async (mode) => {
  mocks.state.pending = {
    candidate: CANDIDATE, locale: 'en' as const, mode, key: { privateKey: 'private', publicKey: 'public' },
    request: { endpoint_url: CANDIDATE.endpoint_url, expires_at: '2099-08-27T00:02:00.000Z',
      group_id: 'group-1', request_id: 'request-1', status: 'pending' }
  };
  mocks.join.mockImplementation(() => { throw new Error('commit_failed'); });

  await expect(completeDesktopSyncGroupJoin()).rejects.toThrow('commit_failed');
  await expect(completeDesktopSyncGroupJoin()).rejects.toThrow('commit_failed');

  expect(mocks.preserve).toHaveBeenCalledOnce();
  mocks.join.mockImplementation(() => JOINED_GROUP);
});

it('does not back up a join that keeps this library', async () => {
  mocks.state.pending = {
    candidate: CANDIDATE, locale: 'en' as const, mode: 'overwrite', key: { privateKey: 'private', publicKey: 'public' },
    request: { endpoint_url: CANDIDATE.endpoint_url, expires_at: '2099-08-27T00:02:00.000Z',
      group_id: 'group-1', request_id: 'request-1', status: 'pending' }
  };
  mocks.existingGroup = JOINED_GROUP;

  await completeDesktopSyncGroupJoin();

  expect(mocks.preserve).not.toHaveBeenCalled();
});

it('refuses a provider other than the one discovery named before touching the library', async () => {
  mocks.state.pending = {
    candidate: CANDIDATE, locale: 'en' as const, mode: 'merge', key: { privateKey: 'private', publicKey: 'public' },
    request: { endpoint_url: CANDIDATE.endpoint_url, expires_at: '2099-08-27T00:02:00.000Z',
      group_id: 'group-1', request_id: 'request-1', status: 'pending' }
  };
  mocks.decrypt.mockResolvedValue(groupInfo(DEVICE.identity_key));

  await expect(completeDesktopSyncGroupJoin()).rejects.toThrow('sync_group_provider_identity_invalid');

  expect(mocks.preserve).not.toHaveBeenCalled();
  expect(mocks.join).not.toHaveBeenCalled();
  expect(mocks.route).not.toHaveBeenCalled();
});
