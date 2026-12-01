// @vitest-environment node
// Exercise discovery ordering without touching a live library.
import type { DesktopDnsSdService } from '@foliole/desktop-dnssd';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../lib/platform/syncProtocolContract.js';
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';
import { loadDesktopSyncGroup } from '../database/syncGroupStore.js';

const state = vi.hoisted(() => ({
  callbacks: null as null | {
    onStarted(): void;
    onService(event: DesktopDnsSdServiceChange): void;
    onError(error: Error): void;
  },
  exchange: vi.fn(async (): Promise<void> => undefined),
  resumePhone: vi.fn()
}));
vi.mock('./desktopPhoneAdoptionResume.js', () => ({ schedulePhoneAdoptionResume: state.resumePhone }));

vi.mock('../database/connection.js', () => ({
  runWithDatabaseConnectionOwner: async (run: () => unknown) => run()
}));
vi.mock('../database/syncGroupMemberStateStore.js', () => ({
  loadDesktopSyncGroupMemberState: vi.fn()
}));
vi.mock('../database/syncGroupStore.js', () => ({ loadDesktopSyncGroup: vi.fn() }));
vi.mock('../database/settingsStore.js', () => ({
  loadJsonSetting: () => null, saveJsonSetting: vi.fn()
}));
vi.mock('./desktopDnsSdRecoverySession.js', () => ({
  startRecoverableDesktopDnsSdSession: (callbacks: NonNullable<typeof state.callbacks>) => {
    state.callbacks = callbacks;
    callbacks.onStarted();
    return { stop: vi.fn(), recover: vi.fn() };
  }
}));
vi.mock('./desktopSyncGroupMemberState.js', () => ({
  exchangeDesktopSyncGroupMemberState: state.exchange,
  publishDesktopSyncGroupMemberState: vi.fn()
}));

import type { DesktopDnsSdServiceChange } from './desktopDnsSd.js';
import {
  loadDesktopSyncGroupMemberEndpoints,
  startDesktopSyncGroupMemberStateSession
} from './desktopSyncGroupMemberStateSession.js';
import { loadDesktopSyncGroupPhoneEndpoints } from './desktopSyncGroupPhoneEndpoints.js';
import type { DesktopSyncGroupPeer } from './desktopSyncGroupRoutes.js';
import {
  clearDesktopSyncGroupRoutes, loadDesktopSyncGroupRoutes,
  removeDesktopSyncGroupRoute, saveDesktopSyncGroupRoute
} from './desktopSyncGroupRoutes.js';
import { lanPeerHttp } from './lanPeerHttp.js';

const group = { group_id: 'test-group', local_device_identity_key: 'mac',
  created_at: '2026-09-27', devices: [], display_name: 'Test' };
let session: ReturnType<typeof startDesktopSyncGroupMemberStateSession>;
let role = 'member';
const activate = vi.fn(async (peer: DesktopSyncGroupPeer) => {
  saveDesktopSyncGroupRoute(peer);
  return true;
});

function service(runtimeId: string, advertisedRole = 'member'): DesktopDnsSdService {
  const name = `Diagnostic-${runtimeId}-${advertisedRole}`;
  return {
    domain: 'local.', host: 'windows.local.', type: '_foliole-sync._tcp',
    name, fqdn: `${name}._foliole-sync._tcp.local.`, interfaceIndex: 1,
    addresses: ['192.0.2.10'], port: 38641,
    txt: { group_id: group.group_id, device_id: 'windows',
      runtime_instance_id: runtimeId, topology_role: advertisedRole }
  };
}

async function emit(kind: DesktopDnsSdServiceChange['kind'], value: ReturnType<typeof service>) {
  state.callbacks?.onService({ kind, service: value });
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
}

beforeEach(() => {
  clearDesktopSyncGroupRoutes();
  vi.clearAllMocks();
  role = 'member';
  state.exchange.mockResolvedValue(undefined);
  vi.spyOn(lanPeerHttp, 'fetch').mockImplementation(vi.fn(async () => ({
    ok: true, json: async () => ({
      group_id: group.group_id, provider_device_id: 'windows',
      provider_device_name: 'Windows', provider_platform: 'Windows 11',
      protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR, topology_role: role
    })
  })) as unknown as typeof fetch);
  session = startDesktopSyncGroupMemberStateSession(
    group, vi.fn(), activate, removeDesktopSyncGroupRoute
  );
});

afterEach(() => {
  session.stop();
  clearDesktopSyncGroupRoutes();
  vi.restoreAllMocks();
});

it('normal departure before replacement preserves the new member route', async () => {
  await emit('found', service('old'));
  await emit('lost', service('old'));
  await emit('found', service('new'));
  expect.soft(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toHaveLength(1);
  expect.soft(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(1);
});

it('delayed loss of the old runtime must preserve a reachable replacement', async () => {
  await emit('found', service('old'));
  await emit('found', service('new'));
  expect.soft(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(1);
  await emit('lost', service('old'));
  expect.soft(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toHaveLength(1);
  expect.soft(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(1);
});

it('member announcement during an older probe must eventually activate collection', async () => {
  let finishExchange!: () => void;
  state.exchange.mockImplementationOnce(() => new Promise<void>((resolve) => {
    finishExchange = resolve;
  }));
  role = 'observing';
  await emit('found', service('new', 'observing'));
  expect(state.exchange).toHaveBeenCalledOnce();
  role = 'member';
  await emit('found', service('new', 'member'));
  finishExchange();
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
  expect(activate).toHaveBeenCalledOnce();
});

it('member announcement after the observing probe activates collection', async () => {
  role = 'observing';
  await emit('found', service('new', 'observing'));
  role = 'member';
  await emit('found', service('new', 'member'));
  expect(activate).toHaveBeenCalledOnce();
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(1);
});

it('keeps a member reachable when one of its network interfaces disappears', async () => {
  await emit('found', service('same'));
  const otherInterface = { ...service('same'), interfaceIndex: 2 };
  await emit('found', otherInterface);
  await emit('lost', otherInterface);
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(1);
  await emit('lost', service('same'));
  expect(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toHaveLength(0);
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(0);
});

it('cannot restore a departed member when its pending exchange completes', async () => {
  let finish!: () => void;
  state.exchange.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
  await emit('found', service('gone'));
  await emit('lost', service('gone'));
  finish();
  await emit('lost', service('gone'));
  expect(activate).not.toHaveBeenCalled();
  expect(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toHaveLength(0);
});

it('coalesces overlapping announcements and activates the latest endpoint after failure', async () => {
  let fail!: (error: Error) => void;
  state.exchange.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { fail = reject; }));
  await emit('found', service('old'));
  await emit('found', { ...service('middle'), port: 38642 });
  await emit('found', { ...service('latest'), port: 38643 });
  expect(state.exchange).toHaveBeenCalledOnce();
  fail(new Error('Old endpoint disconnected'));
  await emit('lost', service('old'));
  expect(state.exchange).toHaveBeenCalledTimes(2);
  expect(activate).toHaveBeenCalledOnce();
  expect(loadDesktopSyncGroupRoutes(group.group_id)[0]?.endpoint_url).toBe('http://192.0.2.10:38643');
});

it('ignores old completion after discovery recovery and consumes the new announcement', async () => {
  let finish!: () => void;
  state.exchange.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
  await emit('found', service('old'));
  state.callbacks?.onError(new Error('Discovery interrupted'));
  state.callbacks?.onStarted();
  await emit('found', service('new'));
  finish();
  await emit('lost', service('old'));
  expect(activate).toHaveBeenCalledOnce();
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(1);
});

it('does not activate pending announcements after stop', async () => {
  let finish!: () => void;
  state.exchange.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
  await emit('found', service('old'));
  await emit('found', service('new'));
  session.stop();
  finish();
  await emit('found', service('late'));
  expect(activate).not.toHaveBeenCalled();
  expect(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toHaveLength(0);
});

it('does not publish an endpoint when discovery finishes after departure', async () => {
  let finish!: (response: Response) => void;
  vi.mocked(lanPeerHttp.fetch).mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
  await emit('found', service('gone'));
  await emit('lost', service('gone'));
  finish(new Response(JSON.stringify({ group_id: group.group_id, provider_device_id: 'windows',
    protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR, topology_role: 'member' })));
  await emit('lost', service('gone'));
  expect(state.exchange).not.toHaveBeenCalled();
  expect(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toHaveLength(0);
});

it('collects from a restarted runtime at the same endpoint without duplicate activation', async () => {
  await emit('found', service('old'));
  await emit('changed', service('old'));
  expect(activate).toHaveBeenCalledOnce();
  await emit('found', service('new'));
  expect(activate).toHaveBeenCalledTimes(2);
  await emit('lost', service('old'));
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(1);
});

it.each(['error', 'restart'] as const)('retires a published endpoint on discovery %s until it is seen again', async (reset) => {
  await emit('found', service('old'));
  expect(loadDesktopSyncGroupRoutes(group.group_id)[0]?.endpoint_url).toBe('http://192.0.2.10:38641');

  if (reset === 'error') state.callbacks?.onError(new Error('Discovery interrupted'));
  else state.callbacks?.onStarted();
  await emit('lost', service('old'));
  expect(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toEqual([]);
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toEqual([]);

  await emit('found', { ...service('new'), addresses: ['192.0.2.20'] });
  expect(loadDesktopSyncGroupMemberEndpoints(group.group_id)[0]?.endpoint_url).toBe('http://192.0.2.20:38641');
  expect(loadDesktopSyncGroupRoutes(group.group_id)[0]?.endpoint_url).toBe('http://192.0.2.20:38641');
});

it.each(['error', 'restart'] as const)('retires a manually discovered route on discovery %s', async (reset) => {
  const route = saveDesktopSyncGroupRoute({
    endpoint_url: 'http://192.0.2.10:38641', group_id: group.group_id, local_device_id: 'mac',
    peer_device_id: 'windows', peer_device_name: 'Windows', peer_platform: 'Windows 11'
  });
  const otherGroupRoute = saveDesktopSyncGroupRoute({
    ...route, group_id: 'other-group', peer_device_id: 'another-window'
  });
  const phoneRoute = saveDesktopSyncGroupRoute({ ...route, peer_device_id: 'phone', peer_platform: 'ios-capacitor' });
  session.stop();
  session = startDesktopSyncGroupMemberStateSession(group, vi.fn(), activate, removeDesktopSyncGroupRoute);
  expect(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toEqual([]);
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toEqual([route, phoneRoute]);

  if (reset === 'error') state.callbacks?.onError(new Error('Discovery interrupted'));
  else state.callbacks?.onStarted();
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toEqual([phoneRoute]);
  expect(loadDesktopSyncGroupRoutes('other-group')).toEqual([otherGroupRoute]);

  await emit('found', { ...service('new'), addresses: ['192.0.2.20'] });
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toEqual([phoneRoute, { ...route, endpoint_url: 'http://192.0.2.20:38641' }]);
});

it('only offers a seen phone to a pending replacement', async () => {
  const phone = service('phone-runtime');
  phone.txt = { ...phone.txt, device_id: syncWireDeviceId('phone'), provider_platform: 'android' };
  await emit('found', phone);
  await vi.dynamicImportSettled();
  expect(state.resumePhone).toHaveBeenCalledWith(syncWireDeviceId('phone'), 'http://192.0.2.10:38641');
  expect(activate).not.toHaveBeenCalled();
  expect(state.exchange).not.toHaveBeenCalled();
});

it('keeps a phone address apart from routes until the phone disappears', async () => {
  vi.mocked(loadDesktopSyncGroup).mockReturnValue({ ...group,
    devices: [{ device_identity_key: 'phone', device_name: 'Phone', platform: 'android' }] } as never);
  const phone = { ...service('phone'),
    txt: { group_id: group.group_id, device_id: syncWireDeviceId('phone'), platform: 'android' } };
  await emit('found', phone);
  expect(loadDesktopSyncGroupPhoneEndpoints(group.group_id)).toEqual([expect.objectContaining({
    peer_device_id: 'phone', peer_platform: 'android', endpoint_url: expect.stringContaining('38641')
  })]);
  expect(loadDesktopSyncGroupMemberEndpoints(group.group_id)).toHaveLength(0);
  expect(loadDesktopSyncGroupRoutes(group.group_id)).toHaveLength(0);
  await emit('lost', phone);
  expect(loadDesktopSyncGroupPhoneEndpoints(group.group_id)).toHaveLength(0);
});
