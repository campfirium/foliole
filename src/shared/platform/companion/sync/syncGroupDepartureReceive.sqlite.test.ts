// @vitest-environment node
import { expect, it, vi } from 'vitest';

import { createSyncGroupDeviceIdentity } from '../../../../../lib/platform/syncGroupUnifiedContract';
import { companionNodeSqliteLibrary } from '../runtime/companionNodeSqlite.testSupport';

import { applyCompanionSyncGroupMemberState, loadCompanionSyncGroupMemberState } from './syncGroupMemberStateStore';
import { joinCompanionSyncGroup } from './syncGroupStore';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../runtime/companionNativeSync.testSupport');
  return {
    Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false },
    registerPlugin: createCompanionNativeSyncStub
  };
});

const groupId = 'departure-group';
const device = (name: string) => createSyncGroupDeviceIdentity({
  device_anchor: crypto.randomUUID(), group_id: groupId, library_path: `/${name}/library.db`, path_flavor: 'posix'
});

it('records only the sender’s own departure from a member that never became ready, never an earlier membership’s', async () => {
  const library = companionNodeSqliteLibrary();
  const local = device('phone');
  const sender = device('leaving');
  const third = device('third');
  try {
    const owner = await library.open();
    await joinCompanionSyncGroup({ mode: 'use-group', endpointUrl: 'http://desktop.local', device: local,
      deviceName: 'Phone', displayName: 'Group', platform: 'android',
      provider: { device: sender, deviceName: 'Leaving', platform: 'android' }, workgroupKey: 'fixture' });
    await owner.runWriter(db => db.run("DELETE FROM sync_group_metadata WHERE key LIKE '%adoption%'"), { kind: 'business' });
    const current = await loadCompanionSyncGroupMemberState();
    const member = current.devices.find(row => row.device_identity_key === sender.identity_key)!;
    await applyCompanionSyncGroupMemberState({ ...current, sender_device_identity_key: sender.identity_key,
      devices: [...current.devices, { ...member, ...{ device_identity_key: third.identity_key,
        device_anchor: third.device_anchor, canonical_library_path: third.canonical_library_path },
      device_name: 'Third' }] }, sender.identity_key);
    const base = await loadCompanionSyncGroupMemberState();
    const joinedAt = '2026-11-01T00:00:00.000Z';
    const departure = (joined: string) => ({ ...base, sender_device_identity_key: sender.identity_key,
      // Still receiving from a third device, so ordinary sync with this phone is not open.
      adopting_from: 'third-device',
      devices: base.devices.map(row => row.device_identity_key === sender.identity_key
        ? { ...row, state: 'left' as const, joined_at: joined, left_at: '2026-11-30T00:00:00.000Z' }
        : row.device_identity_key === third.identity_key
          ? { ...row, state: 'left' as const, left_at: '2026-11-30T00:00:00.000Z' } : row) });
    const state = () => owner.read(db => db.query<{ state: string }>(
      'SELECT state FROM sync_group_devices WHERE device_identity_key = ?', [sender.identity_key]));
    await owner.runWriter(db => db.run('UPDATE sync_group_devices SET joined_at = ? WHERE device_identity_key = ?',
      [joinedAt, sender.identity_key]), { kind: 'business' });

    await applyCompanionSyncGroupMemberState(departure('2026-10-01T00:00:00.000Z'), sender.identity_key);
    expect(await state()).toEqual([{ state: 'active' }]);
    const applied = await applyCompanionSyncGroupMemberState(departure(joinedAt), sender.identity_key);
    expect(applied.normal_sync_ready).toBe(false);
    expect(await state()).toEqual([{ state: 'left' }]);
    expect(await owner.read(db => db.query('SELECT state FROM sync_group_devices WHERE device_identity_key = ?',
      [third.identity_key]))).toEqual([{ state: 'active' }]);
  } finally { await library.dispose(); }
});
