import { beforeEach, expect, it, vi } from 'vitest';

/* eslint-disable import/order -- Vitest mocks must register before the subject loads. */
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';
import { getRuntime } from './desktopSyncGroupAutoSync.testSupport.js';
import { recoverDesktopSyncGroupDiscovery, runDesktopManualSyncWithDiscovery,
  startDesktopSyncGroupAutoSync, stopDesktopSyncGroupAutoSync } from './desktopSyncGroupAutoSync.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadDesktopSyncGroupDiscoveryError } from './desktopSyncGroupDiscoveryStatus.js';
import { loadDesktopSyncGroupRoutes } from './desktopSyncGroupRoutes.js';

const phoneSync = vi.hoisted(() => ({ toDial: vi.fn(() => [] as unknown[]), sync: vi.fn(async () => true) }));
vi.mock('./desktopPhoneManualSync.js', () => ({
  loadDesktopPhonesToDial: phoneSync.toDial, syncDesktopPhonesNow: phoneSync.sync
}));

const runtime = getRuntime();
const desktop = { endpoint_url: 'http://windows:38641', group_id: 'group-1', local_device_id: 'desktop-a',
  peer_device_id: 'desktop-b', peer_device_name: 'Windows', peer_platform: 'win32' };
const phone = { ...desktop, endpoint_url: 'http://phone:38641', peer_device_id: 'phone',
  peer_device_name: 'Phone', peer_platform: 'ios-capacitor' };

beforeEach(() => {
  stopDesktopSyncGroupAutoSync();
  vi.clearAllMocks();
  runtime.participating = true;
  runtime.persistedRoute = null;
  runtime.memberSessionArgs = null;
  runtime.memberEndpoints = [];
  runtime.requireOwner = false;
  runtime.discovery.mockResolvedValue([]);
});

it('continues a pending Readwise switch on discovery changes and completed sync', async () => {
  await startDesktopSyncGroupAutoSync();
  runtime.memberSessionArgs?.onChanged();
  runtime.syncCompleted?.();
  await vi.waitFor(() => expect(runtime.readwiseContinue).toHaveBeenCalledTimes(2));
});

it('activates desktops without opening reverse rounds to phones', async () => {
  await startDesktopSyncGroupAutoSync();
  await expect(runtime.memberSessionArgs?.onMember(desktop)).resolves.toBe(true);
  await expect(runtime.memberSessionArgs?.onMember(phone)).resolves.toBe(false);
  expect(loadDesktopSyncGroupRoutes('group-1')).toEqual([desktop]);
  expect(runtime.refreshUpstream).toHaveBeenCalledOnce();
  expect(runtime.freshness).toHaveBeenCalledWith(true);
  expect(runtime.updateRole).not.toHaveBeenCalled();
});

it('coalesces duplicate discovery activation for a peer', async () => {
  let finish: () => void = () => {};
  runtime.refreshUpstream.mockImplementationOnce(() => new Promise<undefined>(resolve => { finish = () => resolve(undefined); }));
  await startDesktopSyncGroupAutoSync();
  const first = runtime.memberSessionArgs?.onMember(desktop);
  const second = runtime.memberSessionArgs?.onMember(desktop);
  expect(first).toBe(second);
  await vi.waitFor(() => expect(runtime.refreshUpstream).toHaveBeenCalledOnce());
  finish();
  await first;
  expect(runtime.refreshUpstream).toHaveBeenCalledOnce();
  expect(runtime.coordinator).not.toHaveBeenCalled();
});

it('removes an unavailable peer while leaving other reachable routes eligible', async () => {
  await startDesktopSyncGroupAutoSync();
  await runtime.memberSessionArgs?.onMember(desktop);
  await runtime.memberSessionArgs?.onMember(phone);
  runtime.memberSessionArgs?.onMemberLost('phone');
  expect(loadDesktopSyncGroupRoutes('group-1')).toEqual([desktop]);
  await vi.waitFor(() => expect(runtime.freshness).toHaveBeenLastCalledWith(true));
});

it('collects desktop endpoints for manual sync without reverse mobile routes', async () => {
  runtime.memberEndpoints = [desktop, phone];
  await runDesktopManualSyncWithDiscovery();
  expect(runtime.coordinator).toHaveBeenCalledWith('manual');
  expect(loadDesktopSyncGroupRoutes('group-1')).toEqual([desktop]);
});

it('discovers and retains every matching peer when manual sync starts without a route', async () => {
  runtime.discovery.mockResolvedValue([desktop, phone].map(peer => ({ endpoint_url: peer.endpoint_url,
    group_id: peer.group_id, provider_device_id: syncWireDeviceId(peer.peer_device_id),
    provider_device_name: peer.peer_device_name, provider_platform: peer.peer_platform })));
  await runDesktopManualSyncWithDiscovery();
  expect(runtime.coordinator).toHaveBeenCalledWith('manual');
  expect(loadDesktopSyncGroupRoutes('group-1').map(peer => peer.peer_device_id)).toEqual(['desktop-b']);
});

it('records no reachable peer without inventing an anchor or starting a round', async () => {
  runtime.requireOwner = true;
  await expect(runDesktopManualSyncWithDiscovery()).resolves.toBeNull();
  expect(runtime.recordNoPeer).toHaveBeenCalledWith('manual');
  expect(runtime.coordinator).not.toHaveBeenCalled();
});

it('reaches phones after the computers only for an explicit sync', async () => {
  runtime.memberEndpoints = [desktop];
  await startDesktopSyncGroupAutoSync();
  await runtime.memberSessionArgs?.onMember(desktop);
  expect(phoneSync.sync).not.toHaveBeenCalled();
  await runDesktopManualSyncWithDiscovery();
  expect(runtime.coordinator.mock.invocationCallOrder[0])
    .toBeLessThan(phoneSync.sync.mock.invocationCallOrder[0]!);
  expect(phoneSync.sync).toHaveBeenCalledWith('group-1');
});

it('does not report no available device when a phone can be dialed', async () => {
  runtime.requireOwner = true;
  phoneSync.toDial.mockReturnValueOnce([phone]);
  await expect(runDesktopManualSyncWithDiscovery()).resolves.toBeNull();
  expect(runtime.recordNoPeer).not.toHaveBeenCalled();
  expect(phoneSync.sync).toHaveBeenCalledWith('group-1');
});

it('reports discovery denial and recovers the existing peer discovery session', async () => {
  await startDesktopSyncGroupAutoSync();
  runtime.memberSessionArgs?.onDiscoveryState(new Error('EACCES'));
  expect(loadDesktopSyncGroupDiscoveryError()).toBe('permission_required');
  runtime.memberSessionArgs?.onDiscoveryState(null);
  expect(loadDesktopSyncGroupDiscoveryError()).toBeNull();
  recoverDesktopSyncGroupDiscovery();
  await vi.waitFor(() => expect(runtime.recoverMembers).toHaveBeenCalledOnce());
});


it('activates after discovery notification while the real database owner is releasing', async () => {
  runtime.requireOwner = true;
  await startDesktopSyncGroupAutoSync();
  runtime.memberSessionArgs?.onChanged();
  await expect(runtime.memberSessionArgs?.onMember(desktop)).resolves.toBe(true);
  expect(runtime.freshness).toHaveBeenCalledWith(true);
  expect(runtime.refreshUpstream).toHaveBeenCalledOnce();
});


it.each(['stop', 'pause', 'leave', 'lost'] as const)(
  'does not revive an activation after %s while its database access is queued', async reason => {
    runtime.requireOwner = true;
    await startDesktopSyncGroupAutoSync();
    let release!: () => void;
    const held = runWithDatabaseConnectionOwner(() => new Promise<void>(resolve => { release = resolve; }));
    let current = true;
    const activation = runtime.memberSessionArgs?.onMember(desktop, () => current);
    if (reason === 'stop') stopDesktopSyncGroupAutoSync();
    if (reason === 'pause') runtime.participating = false;
    if (reason === 'leave') runtime.group.group_id = 'other-group';
    if (reason === 'lost') {
      current = false;
      runtime.memberSessionArgs?.onMemberLost(desktop.peer_device_id);
    }
    release();
    try {
      await held;
      expect(await activation).toBe(false);
      expect(loadDesktopSyncGroupRoutes('group-1')).toEqual([]);
      expect(runtime.coordinator).not.toHaveBeenCalled();
    } finally { runtime.group.group_id = 'group-1'; }
  }
);

it('reports failed activation and permits a later member event without restarting', async () => {
  await startDesktopSyncGroupAutoSync();
  runtime.refreshUpstream.mockRejectedValueOnce(new Error('sync failed'));
  expect(await runtime.memberSessionArgs?.onMember(desktop)).toBe(false);
  expect(loadDesktopSyncGroupDiscoveryError()).toBe('unavailable');
  expect(await runtime.memberSessionArgs?.onMember(desktop)).toBe(true);
  expect(runtime.refreshUpstream).toHaveBeenCalledTimes(2);
});

it('does not start a discovery session after a queued startup was stopped', async () => {
  runtime.requireOwner = true;
  let release!: () => void;
  const held = runWithDatabaseConnectionOwner(() => new Promise<void>(resolve => { release = resolve; }));
  const starting = startDesktopSyncGroupAutoSync();
  stopDesktopSyncGroupAutoSync();
  release();
  await held;
  await starting;
  expect(runtime.memberSessionArgs).toBeNull();
});

it('queues recovery eligibility behind an existing database owner', async () => {
  runtime.requireOwner = true;
  await startDesktopSyncGroupAutoSync();
  let release!: () => void;
  const held = runWithDatabaseConnectionOwner(() => new Promise<void>(resolve => { release = resolve; }));
  recoverDesktopSyncGroupDiscovery();
  await Promise.resolve();
  expect(runtime.recoverMembers).not.toHaveBeenCalled();
  release();
  await held;
  await vi.waitFor(() => expect(runtime.recoverMembers).toHaveBeenCalledOnce());
});

it('routes a manual run to the coordinator when the bound relay is available and LAN is absent', async () => {
  runtime.canAttemptRelay.mockReturnValueOnce(true);
  await runDesktopManualSyncWithDiscovery();
  expect(runtime.discovery).toHaveBeenCalledOnce();
  expect(runtime.coordinator).toHaveBeenCalledWith('manual');
  expect(runtime.recordNoPeer).not.toHaveBeenCalled();
});

it('keeps manual synchronization available when automatic participation is disabled', async () => {
  runtime.participating = false;
  runtime.memberEndpoints = [desktop];
  await runDesktopManualSyncWithDiscovery();
  expect(runtime.coordinator).toHaveBeenCalledWith('manual');
  expect(runtime.freshness).toHaveBeenCalledWith(false);
});
