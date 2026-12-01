import { beforeEach, expect, it, vi } from 'vitest';

import { syncDeviceAlias } from '../../../../../lib/platform/syncDeviceAlias';

const mocks = vi.hoisted(() => ({
  apply: vi.fn(),
  listener: null as null | ((event: Record<string, unknown>) => void),
  query: vi.fn(),
  resolve: vi.fn()
}));

// Stands in an alias for the identity, so an operation that skips translation fails here.
vi.mock('../../../../../lib/platform/syncWireDeviceId', async () => ({
  syncWireDeviceId: (await import('../../../../../lib/platform/syncDeviceAlias')).syncDeviceAlias
}));
vi.mock('../../../../../lib/platform/syncGroupMemberStateContract', () => ({
  parseSyncGroupMemberState: (state: unknown) => state
}));
vi.mock('../../companionWorkspaceRuntimeRepository', () => ({
  FolioleCompanionSync: {
    addListener: vi.fn((_name: string, listener: (event: Record<string, unknown>) => void) => {
      mocks.listener = listener;
      return Promise.resolve({ remove: vi.fn() });
    }),
    resolveSyncGroupDataRequest: mocks.resolve
  }
}));
vi.mock('../runtime/iosCompanionDatabaseBootstrap', () => ({
  getIosCompanionDatabaseOwner: () => ({
    read: (task: (db: unknown) => Promise<unknown>) => task({ query: mocks.query })
  })
}));
vi.mock('./syncGroupMemberStateStore', () => ({
  applyCompanionSyncGroupMemberState: mocks.apply, loadCompanionSyncGroupMemberState: vi.fn()
}));
vi.mock('./framed/companionRequestSyncPeerState', () => ({ rememberCompanionRequestSyncProviderState: vi.fn() }));

import { ensureCompanionSyncGroupDataOwner } from './syncGroupProviderDataOwner';

const IDENTITY = 'identity-/Users/张三/foliole.db';
const row = (usable: number) => ({ device_identity_key: IDENTITY, device_name: 'Mac', usable });

async function ask(operation: string, payload: Record<string, unknown>) {
  await ensureCompanionSyncGroupDataOwner();
  mocks.resolve.mockClear();
  mocks.listener?.({ operation, payload, request_id: 'request' });
  await vi.waitFor(() => expect(mocks.resolve).toHaveBeenCalled());
  return mocks.resolve.mock.calls[0]?.[0] as Record<string, unknown>;
}
const verify = () => ask('verify_device', { group_id: 'group', device_alias: syncDeviceAlias(IDENTITY) });

beforeEach(() => {
  mocks.query.mockReset();
  mocks.apply.mockReset().mockResolvedValue({ local_exited: false, normal_sync_ready: false, state: {} });
  mocks.resolve.mockResolvedValue(undefined);
});

it('names the identity behind a wire ID and refuses unknown, left or ambiguous ones', async () => {
  mocks.query.mockResolvedValue([row(1)]);
  await expect(verify()).resolves.toMatchObject({
    result: { active: true, device_identity_key: IDENTITY, device_name: 'Mac' } });
  mocks.query.mockResolvedValue([row(0)]);
  await expect(verify()).resolves.toMatchObject({ result: { active: false } });
  mocks.query.mockResolvedValue([]);
  await expect(verify()).resolves.toMatchObject({ result: { active: false } });
  mocks.query.mockResolvedValue([row(1), row(0)]);
  await expect(verify()).resolves.toMatchObject({ error: 'sync_device_alias_ambiguous' });
});

it('applies a member state only when its sender produces the signing wire ID', async () => {
  const state = { sender_device_identity_key: IDENTITY, group_id: 'group' };
  await ask('apply_member_state', { device_alias: syncDeviceAlias(IDENTITY), state });
  expect(mocks.apply).toHaveBeenCalledWith(state, IDENTITY);
  mocks.apply.mockClear();
  await expect(ask('apply_member_state', { device_alias: syncDeviceAlias('someone-else'), state }))
    .resolves.toMatchObject({ error: 'sync_group_member_state_identity_mismatch' });
  expect(mocks.apply).not.toHaveBeenCalled();
});
