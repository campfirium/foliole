import type { SyncGroupPayload } from '../../lib/platform/syncGroupContract.js';
import { evaluateSyncProtocolCompatibility } from '../../lib/platform/syncProtocolContract.js';
import { isMobileSyncPlatform } from '../../lib/platform/syncSchedulingPlatform.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadDesktopSyncGroupMemberState } from '../database/syncGroupMemberStateStore.js';
import { loadDesktopSyncGroup } from '../database/syncGroupStore.js';

import { resolveCompanionMdnsServiceEndpoints } from './companionMdnsServiceEndpoints.js';
import {
  startRecoverableDesktopDnsSdSession, type RecoverableDesktopDnsSdSession
} from './desktopDnsSdRecoverySession.js';
import { createDesktopSyncGroupMemberDiscovery, type MemberObservation } from './desktopSyncGroupMemberDiscovery.js';
import {
  exchangeDesktopSyncGroupMemberState,
  publishDesktopSyncGroupMemberState
} from './desktopSyncGroupMemberState.js';
import { isCurrentGroupPeerService, readSyncGroupServiceDeviceId } from './desktopSyncGroupPeerService.js';
import { forgetDesktopSyncGroupPhone, rememberDesktopSyncGroupPhone } from './desktopSyncGroupPhoneEndpoints.js';
import type { DesktopSyncGroupPeer } from './desktopSyncGroupRoutes.js';
import { loadDesktopSyncGroupRoutes } from './desktopSyncGroupRoutes.js';
import { lanPeerHttp } from './lanPeerHttp.js';

const endpoints = new Map<string, DesktopSyncGroupPeer>();

export function startDesktopSyncGroupMemberStateSession(
  group: SyncGroupPayload,
  onChanged: () => void,
  onMember: (peer: DesktopSyncGroupPeer, isCurrent: () => boolean) => Promise<boolean> = async () => false,
  onMemberLost: (deviceId: string) => void = () => undefined,
  onDiscoveryState: (error: Error | null) => void = () => undefined
): RecoverableDesktopDnsSdSession {
  let active = true;
  let started = false;
  const activatedMembers = new Map<string, string>();
  const forgetMember = (deviceId: string) => {
    endpoints.delete(deviceId);
    activatedMembers.delete(deviceId);
    onMemberLost(deviceId);
  };
  const discovery = createDesktopSyncGroupMemberDiscovery(
    (observation, isCurrent) => probeAndExchange(group, observation,
      activatedMembers, onChanged, onMember, () => active && isCurrent(), onDiscoveryState),
    forgetMember
  );
  const resetDiscovery = () => {
    discovery.reset();
    forgetDesktopSyncGroupPhone();
    const routes = loadDesktopSyncGroupRoutes(group.group_id).filter(peer => !isMobileSyncPlatform(peer.peer_platform));
    const peers = [...loadDesktopSyncGroupMemberEndpoints(group.group_id), ...routes];
    const deviceIds = new Set(peers.map(peer => peer.peer_device_id));
    for (const deviceId of deviceIds) forgetMember(deviceId);
  };
  const runtime = startRecoverableDesktopDnsSdSession({
    onError: (error) => { resetDiscovery(); onDiscoveryState(error); },
    onStarted: () => {
      // The initial join may already have a route before the first browse starts.
      if (started) resetDiscovery();
      started = true;
      onDiscoveryState(null);
    },
    onService: ({ kind, service }) => {
      if (!active) return;
      if (!isCurrentGroupPeerService(service, group)) return;
      const deviceId = readSyncGroupServiceDeviceId(service);
      if (!deviceId) return;
      const known = group.devices.find(device => device.device_identity_key === deviceId);
      if (isMobileSyncPlatform(known?.platform ?? String(service.txt.provider_platform ?? service.txt.platform ?? '')))
        return observePhone(group, deviceId, kind, service);
      if (kind === 'lost') return discovery.lost(deviceId, service);
      const endpointUrl = resolveCompanionMdnsServiceEndpoints(service)[0];
      if (!endpointUrl) return;
      discovery.found({ deviceId, endpointUrl, service });
    }
  });
  return {
    recover: () => runtime.recover(),
    stop: () => {
      active = false;
      discovery.reset();
      runtime.stop();
      endpoints.clear(); activatedMembers.clear();
      forgetDesktopSyncGroupPhone();
    }
  };
}

/** Phones are no route or upstream: their address serves "sync now" and an unfinished replacement from them. */
function observePhone(group: SyncGroupPayload, deviceId: string, kind: string,
  service: Parameters<typeof resolveCompanionMdnsServiceEndpoints>[0]) {
  const endpointUrl = kind === 'lost' ? undefined : resolveCompanionMdnsServiceEndpoints(service)[0];
  if (!endpointUrl) return forgetDesktopSyncGroupPhone(deviceId);
  const known = group.devices.find(device => device.device_identity_key === deviceId);
  rememberDesktopSyncGroupPhone({ endpoint_url: endpointUrl, group_id: group.group_id,
    local_device_id: group.local_device_identity_key, peer_device_id: deviceId,
    peer_device_name: known?.device_name ?? deviceId, peer_platform: known?.platform ?? 'android' });
  void import('./desktopPhoneAdoptionResume.js').then(({ schedulePhoneAdoptionResume }) =>
    schedulePhoneAdoptionResume(deviceId, endpointUrl));
}

export function loadDesktopSyncGroupMemberEndpoints(groupId: string) {
  return [...endpoints.values()].filter((peer) => peer.group_id === groupId);
}

export async function exchangeDesktopSyncGroupMemberStateWithDevice(deviceId: string) {
  const peer = endpoints.get(deviceId);
  if (!peer) return false;
  await exchangeDesktopSyncGroupMemberState(peer);
  return true;
}

export async function exchangeAllDesktopSyncGroupMemberStates() {
  const results = await Promise.allSettled([...endpoints.values()].map((peer) =>
    exchangeDesktopSyncGroupMemberState(peer)));
  return results.some((result) => result.status === 'fulfilled');
}

export async function publishWatchedFolderGroupMemberState() {
  const group = await runWithDatabaseConnectionOwner(() => loadDesktopSyncGroup());
  if (!group) return;
  const peers = new Map<string, DesktopSyncGroupPeer>();
  for (const peer of [...endpoints.values(), ...loadDesktopSyncGroupRoutes(group.group_id)]) {
    if (peer.group_id === group.group_id) peers.set(peer.peer_device_id, peer);
  }
  await Promise.allSettled([...peers.values()].map(peer => exchangeDesktopSyncGroupMemberState(peer)));
}

export async function publishDesktopSyncGroupDeparture(groupId: string, senderDeviceId: string) {
  const state = await runWithDatabaseConnectionOwner(() => loadDesktopSyncGroupMemberState({ groupId, senderDeviceId }));
  const peers = [...endpoints.values()].filter((peer) => peer.group_id === groupId);
  const results = await Promise.allSettled(peers.map((peer) =>
    publishDesktopSyncGroupMemberState(peer, state)));
  return results.some((result) => result.status === 'fulfilled');
}

async function probeAndExchange(
  group: SyncGroupPayload,
  observation: MemberObservation,
  activatedMembers: Map<string, string>,
  onChanged: () => void,
  onMember: (peer: DesktopSyncGroupPeer, isCurrent: () => boolean) => Promise<boolean>,
  isCurrent: () => boolean,
  onDiscoveryState: (error: Error | null) => void
) {
  const { deviceId, endpointUrl, service } = observation;
  try {
    const qualified = await probe(group, deviceId, endpointUrl);
    if (!qualified || !isCurrent()) return;
    const { peer } = qualified;
    if (isMobileSyncPlatform(peer.peer_platform)) return;
    endpoints.set(deviceId, peer);
    await exchangeDesktopSyncGroupMemberState(peer);
    if (!isCurrent()) return;
    onChanged();
    const activation = JSON.stringify([service.txt.runtime_instance_id, peer.endpoint_url]);
    if (activatedMembers.get(deviceId) !== activation
        && await onMember(peer, isCurrent) && isCurrent()) {
      activatedMembers.set(deviceId, activation);
      onDiscoveryState(null);
    }
  } catch (error) {
    if (isCurrent()) onDiscoveryState(error instanceof Error ? error : new Error(String(error)));
    console.info('[sync-group] member state exchange paused', {
      error: error instanceof Error ? error.message : String(error), peerDeviceId: deviceId
    });
  }
}

async function probe(group: SyncGroupPayload, deviceId: string, endpointUrl: string) {
  const response = await lanPeerHttp.fetch(`${endpointUrl}/companion/discovery`, {
    signal: AbortSignal.timeout(2_000)
  });
  if (!response.ok) return null;
  const discovery = await response.json() as Record<string, unknown>;
  if (discovery.group_id !== group.group_id || discovery.provider_device_id !== deviceId ||
      evaluateSyncProtocolCompatibility(discovery.protocol).status !== 'compatible') return null;
  return { peer: {
    endpoint_url: endpointUrl,
    group_id: group.group_id,
    local_device_id: group.local_device_identity_key,
    peer_device_id: deviceId,
    peer_device_name: text(discovery.provider_device_name) ?? deviceId,
    peer_platform: text(discovery.provider_platform) ?? 'desktop'
  } satisfies DesktopSyncGroupPeer };
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
