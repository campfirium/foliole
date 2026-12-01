import { expect, it, vi } from 'vitest';

import { FRAMED_SYNC_PROTOCOL_VERSION } from '../../lib/core/sync/framedSyncContract.js';
import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../lib/platform/syncProtocolContract.js';
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';

import { assertDesktopSyncGroupPeerCompatible } from './desktopSyncGroupPeerCompatibility.js';
import { rememberDesktopPeerTier } from './desktopSyncUpstream.js';

vi.mock('./desktopSyncUpstream.js', () => ({ rememberDesktopPeerTier: vi.fn() }));

const peer = {
  endpoint_url: 'http://peer.local', group_id: 'group-1', local_device_id: 'local-1',
  peer_device_id: 'peer-1', peer_device_name: 'Peer', peer_platform: 'darwin'
};

function response(protocol: unknown = CURRENT_SYNC_PROTOCOL_DESCRIPTOR, topologyRole = 'anchor') {
  return {
    json: vi.fn(async () => ({ group_id: 'group-1', protocol, provider_device_id: syncWireDeviceId('peer-1'),
      provider_platform: 'darwin', topology_role: topologyRole })),
    ok: true,
    status: 200
  } as unknown as Response;
}

it('accepts a peer only when its complete descriptor and identity match', async () => {
  const request = vi.fn(async () => response());
  await expect(assertDesktopSyncGroupPeerCompatible(peer, request as typeof fetch)).resolves.toBeUndefined();
  expect(request).toHaveBeenCalledWith('http://peer.local/companion/discovery', {
    signal: expect.any(AbortSignal)
  });
});

it('accepts an explicit desktop member collection route', async () => {
  await expect(assertDesktopSyncGroupPeerCompatible(
    peer,
    vi.fn(async () => response(CURRENT_SYNC_PROTOCOL_DESCRIPTOR, 'member')) as typeof fetch
  )).resolves.toBeUndefined();
});

it('rejects a v4 peer missing the complete member capability', async () => {
  const protocol = {
    ...CURRENT_SYNC_PROTOCOL_DESCRIPTOR,
    capabilities: CURRENT_SYNC_PROTOCOL_DESCRIPTOR.capabilities
      .filter((capability) => capability !== 'complete-member-data-plane')
  };
  await expect(assertDesktopSyncGroupPeerCompatible(
    peer, vi.fn(async () => response(protocol)) as typeof fetch
  )).rejects.toThrow('sync_group_peer_incompatible:required_capability_missing');
});

it('rejects a provider missing the current request transport', async () => {
  const transportCapability = `framed-sync-v${FRAMED_SYNC_PROTOCOL_VERSION}`;
  expect(CURRENT_SYNC_PROTOCOL_DESCRIPTOR.capabilities).toContain(transportCapability);
  const protocol = {
    ...CURRENT_SYNC_PROTOCOL_DESCRIPTOR,
    capabilities: CURRENT_SYNC_PROTOCOL_DESCRIPTOR.capabilities
      .filter((capability) => capability !== transportCapability)
  };
  expect(protocol.capabilities).not.toContain(transportCapability);
  expect(protocol.capabilities).toHaveLength(CURRENT_SYNC_PROTOCOL_DESCRIPTOR.capabilities.length - 1);
  await expect(assertDesktopSyncGroupPeerCompatible(
    peer, vi.fn(async () => response(protocol)) as typeof fetch
  )).rejects.toThrow('sync_group_peer_incompatible:required_capability_missing');
});

it('gives a phone no place among the known desktop priorities', async () => {
  vi.mocked(rememberDesktopPeerTier).mockClear();
  await assertDesktopSyncGroupPeerCompatible({ ...peer, peer_platform: 'android' },
    vi.fn(async () => response()) as typeof fetch);
  expect(rememberDesktopPeerTier).not.toHaveBeenCalled();
});
