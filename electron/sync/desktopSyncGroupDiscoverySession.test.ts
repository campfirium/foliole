import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { SyncGroupDiscoverySnapshot } from '../../lib/platform/syncGroupDiscoveryContract.js';
import { serializeSyncProtocolTxt } from '../../lib/platform/syncProtocolContract.js';
import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../lib/platform/syncProtocolContract.js';

const runtime = vi.hoisted(() => ({
  onError: null as null | ((error: Error) => void),
  onService: null as null | ((event: Record<string, unknown>) => void),
  stop: vi.fn()
}));

vi.mock('./desktopDnsSd.js', () => ({
  startDesktopDnsSdSession: (callbacks: typeof runtime) => {
    runtime.onError = callbacks.onError;
    runtime.onService = callbacks.onService;
    return { stop: runtime.stop };
  }
}));
vi.mock('./syncGroupRuntimeInstance.js', () => ({ loadSyncGroupRuntimeInstanceId: () => 'runtime-local' }));

import { DesktopSyncGroupDiscoverySession } from './desktopSyncGroupDiscoverySession.js';
import { DESKTOP_SYNC_GROUP_DISCOVERY_GRACE_MS } from './desktopSyncGroupDiscoveryTiming.js';

beforeEach(() => {
  vi.clearAllMocks();
  runtime.onError = null;
  runtime.onService = null;
});

afterEach(() => vi.useRealTimers());

it('publishes found, changed, and lost until explicitly stopped', async () => {
  const snapshots: Array<{ change: string; status: string }> = [];
  const fetchDiscovery = vi.fn(async () => new Response(JSON.stringify({
    group_display_name: 'Daily Group', group_id: 'group-1', group_tag: 'tag-1',
    provider_device_id: 'device-a', provider_device_name: 'Mac', provider_platform: 'darwin',
    protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR, timeline_id: 'timeline-1', topology_role: 'anchor'
  })));
  const session = new DesktopSyncGroupDiscoverySession((snapshot: SyncGroupDiscoverySnapshot) => snapshots.push(snapshot), fetchDiscovery);
  const service = { addresses: ['192.168.0.12'], fqdn: 'daily._foliole-sync._tcp.local', name: 'Daily', port: 38641,
    txt: { device_id: 'device-a', group_id: 'group-1', group_tag: 'tag-1',
      provider_platform: 'darwin', runtime_instance_id: 'remote',
      ...serializeSyncProtocolTxt() } };

  session.start();
  runtime.onService?.({ kind: 'found', service });
  await vi.waitFor(() => expect(snapshots.some(({ change }) => change === 'found')).toBe(true));
  runtime.onService?.({ kind: 'changed', service });
  await vi.waitFor(() => expect(snapshots.some(({ change }) => change === 'changed')).toBe(true));
  runtime.onService?.({ kind: 'lost', service });
  session.stop();

  expect(snapshots.map(({ change }) => change)).toEqual(['started', 'found', 'changed', 'lost', 'stopped']);
  expect(runtime.stop).toHaveBeenCalledOnce();
});

it('identifies a protocol rejection during discovery', async () => {
  const snapshots: SyncGroupDiscoverySnapshot[] = [];
  const incompatible = new DesktopSyncGroupDiscoverySession((snapshot: SyncGroupDiscoverySnapshot) => snapshots.push(snapshot),
    vi.fn(async () => new Response(JSON.stringify({
      group_id: 'group-1', group_tag: 'tag-1', protocol: null
    }))));
  incompatible.start();
  runtime.onService?.({ kind: 'found', service: { addresses: ['192.168.0.12'],
    domain: 'local.', fqdn: 'old', host: 'old.local.', interfaceIndex: 1,
    name: 'Old', port: 1, type: '_foliole-sync._tcp',
    txt: { group_id: 'group-1', group_tag: 'tag-1', runtime_instance_id: 'remote' } } });
  await vi.waitFor(() => expect(snapshots.at(-1)?.status).toBe('incompatible'));
  expect(snapshots.at(-1)?.error_code).toBe('protocol_incompatible');

  incompatible.stop();
  expect(snapshots.some(({ status }) => status === 'searching')).toBe(true);
});

it('reports a macOS local-network denial without calling an unknown browse error a denial', () => {
  const snapshots: SyncGroupDiscoverySnapshot[] = [];
  const session = new DesktopSyncGroupDiscoverySession((snapshot) => snapshots.push(snapshot),
    fetch, 'darwin');

  session.start();
  runtime.onError?.(new Error('desktop_dnssd_browse_failed: -65570'));
  expect(snapshots.at(-1)?.status).toBe('permission_required');

  session.start();
  runtime.onError?.(new Error('desktop_dnssd_browse_failed: -65537'));
  expect(snapshots.at(-1)?.status).toBe('unavailable');
  session.stop();
});

it('ends a failed resolved route without probing advertised address fallbacks', async () => {
  const snapshots: SyncGroupDiscoverySnapshot[] = [];
  const fetchDiscovery = vi.fn(async (url: string | URL | Request) => {
    if (String(url).includes('169.254.161.89')) throw new Error('unreachable route');
    return new Response(JSON.stringify({
      group_display_name: 'Daily Group', group_id: 'group-1', group_tag: 'tag-1',
      protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR, provider_device_id: 'device-a',
      provider_platform: 'darwin', topology_role: 'anchor'
    }));
  });
  const session = new DesktopSyncGroupDiscoverySession((snapshot) => snapshots.push(snapshot), fetchDiscovery);
  session.start();
  runtime.onService?.({ kind: 'found', service: { addresses: ['169.254.161.89'],
    domain: 'local.', fqdn: 'daily', host: 'daily.local.', interfaceIndex: 1,
    name: 'Daily', port: 38641, type: '_foliole-sync._tcp',
    txt: { device_id: 'device-a', group_id: 'group-1', group_tag: 'tag-1', provider_platform: 'darwin',
      ...serializeSyncProtocolTxt(),
      ipv4_addresses: '192.168.0.10,169.254.161.89', runtime_instance_id: 'remote' } } });

  await vi.waitFor(() => expect(snapshots.at(-1)?.status).toBe('connection_failed'));
  expect(fetchDiscovery).toHaveBeenCalledOnce();
});

it('keeps discovery open while a found provider probe is still pending', async () => {
  vi.useFakeTimers();
  let finishProbe!: (response: Response) => void;
  const snapshots: SyncGroupDiscoverySnapshot[] = [];
  const session = new DesktopSyncGroupDiscoverySession(
    (snapshot) => snapshots.push(snapshot),
    vi.fn(() => new Promise<Response>((resolve) => { finishProbe = resolve; }))
  );
  const service = { addresses: ['192.168.0.12'], domain: 'local.', fqdn: 'daily',
    host: 'daily.local.', interfaceIndex: 1, name: 'Daily', port: 38641,
    type: '_foliole-sync._tcp', txt: { device_id: 'device-a', group_id: 'group-1',
      group_tag: 'tag-1', provider_platform: 'darwin', runtime_instance_id: 'remote',
      ...serializeSyncProtocolTxt() } };

  session.start();
  runtime.onService?.({ kind: 'found', service });
  await vi.advanceTimersByTimeAsync(DESKTOP_SYNC_GROUP_DISCOVERY_GRACE_MS);
  expect(snapshots.map(({ change }) => change)).toEqual(['started']);

  finishProbe(new Response(JSON.stringify({
    group_display_name: 'Daily Group', group_id: 'group-1', group_tag: 'tag-1',
    provider_device_id: 'device-a', provider_platform: 'darwin', topology_role: 'anchor',
    protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR
  })));
  await vi.waitFor(() => expect(snapshots.some(({ change }) => change === 'found')).toBe(true));
  session.stop();
});

it('offers a computer over a phone that serves the same group', async () => {
  const snapshots: SyncGroupDiscoverySnapshot[] = [];
  const platforms: Record<string, string> = { '192.168.0.21': 'android-capacitor', '192.168.0.22': 'darwin' };
  const session = new DesktopSyncGroupDiscoverySession((snapshot) => snapshots.push(snapshot),
    vi.fn(async (url: string | URL | Request) => {
      const address = new URL(String(url)).hostname;
      return new Response(JSON.stringify({ group_display_name: 'Daily Group', group_id: 'group-1', group_tag: 'tag-1',
        provider_device_id: address, provider_platform: platforms[address], protocol: CURRENT_SYNC_PROTOCOL_DESCRIPTOR }));
    }));
  session.start();
  for (const address of Object.keys(platforms)) {
    runtime.onService?.({ kind: 'found', service: { addresses: [address], domain: 'local.', fqdn: address,
      host: `${address}.`, interfaceIndex: 1, name: address, port: 38641, type: '_foliole-sync._tcp',
      txt: { device_id: address, group_id: 'group-1', group_tag: 'tag-1', ipv4_addresses: address,
        runtime_instance_id: 'remote', ...serializeSyncProtocolTxt() } } });
    await vi.waitFor(() => expect(snapshots.at(-1)?.candidates.length).toBe(1));
  }
  await vi.waitFor(() => expect(snapshots.at(-1)?.candidates[0]?.provider_platform).toBe('darwin'));
  session.stop();
});
