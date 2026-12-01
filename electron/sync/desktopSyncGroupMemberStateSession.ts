import type { SyncGroupPayload } from '../../lib/platform/syncGroupContract.js';
import { evaluateSyncProtocolCompatibility } from '../../lib/platform/syncProtocolContract.js';
import { isMobileSyncPlatform } from '../../lib/platform/syncSchedulingPlatform.js';
import { syncDeviceForWireId } from '../../lib/platform/syncWireDeviceResolution.js';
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
  // Discovery is keyed by the wire ID; routes and endpoints by the identity behind it.
  const identities = new Map<string, string>();
  const forgetMember = (deviceId: string) => {
    endpoints.delete(deviceId);
    activatedMembers.delete(deviceId);
    onMemberLost(deviceId);
  };
  const discovery = createDesktopSyncGroupMemberDiscovery(
    (observation, isCurrent) => probeAndExchange(group, observation, identities,
      activatedMembers, onChanged, onMember, () => active && isCurrent(), onDiscoveryState),
    wireDeviceId => forgetMember(identities.get(wireDeviceId) ?? wireDeviceId)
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
    // Members can join after this session starts, so each announcement is named from the current rows.
    onService: (event) => {
      void runWithDatabaseConnectionOwner(() => {
        if (active) announceMember(group, event, identities, discovery);
      }).catch((error) => console.warn('[sync-group] member announcement ignored', error));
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

function announceMember(group: SyncGroupPayload,
  { kind, service }: Parameters<Parameters<typeof startRecoverableDesktopDnsSdSession>[0]['onService']>[0],
  identities: Map<string, string>, discovery: ReturnType<typeof createDesktopSyncGroupMemberDiscovery>) {
  if (!isCurrentGroupPeerService(service, group)) return;
  const wireDeviceId = readSyncGroupServiceDeviceId(service);
  if (!wireDeviceId) return;
  const known = syncDeviceForWireId(loadDesktopSyncGroup()?.devices ?? group.devices, wireDeviceId);
  if (known) identities.set(wireDeviceId, known.device_identity_key);
  if (isMobileSyncPlatform(known?.platform ?? String(service.txt.provider_platform ?? service.txt.platform ?? '')))
    return observePhone(group, wireDeviceId, identities.get(wireDeviceId), known, kind, service);
  if (kind === 'lost') return discovery.lost(wireDeviceId, service);
  const endpointUrl = resolveCompanionMdnsServiceEndpoints(service)[0];
  if (!endpointUrl) return;
  discovery.found({ deviceId: wireDeviceId, endpointUrl, service });
}

/** Phones are no route or upstream: their address serves "sync now" and an unfinished replacement from them. */
function observePhone(group: SyncGroupPayload, wireDeviceId: string, deviceId: string | undefined,
  known: SyncGroupPayload['devices'][number] | null, kind: string,
  service: Parameters<typeof resolveCompanionMdnsServiceEndpoints>[0]) {
  const endpointUrl = kind === 'lost' ? undefined : resolveCompanionMdnsServiceEndpoints(service)[0];
  if (!endpointUrl) {
    if (deviceId) forgetDesktopSyncGroupPhone(deviceId);
    return;
  }
  // Without its identity a phone cannot be dialed; a replacement from it is still found by wire ID.
  if (deviceId) rememberDesktopSyncGroupPhone({ endpoint_url: endpointUrl, group_id: group.group_id,
    local_device_id: group.local_device_identity_key, peer_device_id: deviceId,
    peer_device_name: known?.device_name ?? deviceId, peer_platform: known?.platform ?? 'android' });
  void import('./desktopPhoneAdoptionResume.js').then(({ schedulePhoneAdoptionResume }) =>
    schedulePhoneAdoptionResume(wireDeviceId, endpointUrl));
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
  identities: Map<string, string>,
  activatedMembers: Map<string, string>,
  onChanged: () => void,
  onMember: (peer: DesktopSyncGroupPeer, isCurrent: () => boolean) => Promise<boolean>,
  isCurrent: () => boolean,
  onDiscoveryState: (error: Error | null) => void
) {
  const { deviceId: wireDeviceId, endpointUrl, service } = observation;
  const resolved = identities.get(wireDeviceId);
  let deviceId = resolved ?? wireDeviceId;
  try {
    const qualified = await probe(group, wireDeviceId, deviceId, endpointUrl);
    if (!qualified || !isCurrent()) return;
    let { peer } = qualified;
    if (isMobileSyncPlatform(peer.peer_platform)) return;
    if (resolved) endpoints.set(deviceId, peer);
    const exchanged = await exchangeDesktopSyncGroupMemberState(peer);
    if (!isCurrent()) return;
    // An unnamed peer gets its endpoint only after its reply proves which identity it is.
    if (!resolved) {
      deviceId = exchanged?.peerDeviceId ?? deviceId;
      identities.set(wireDeviceId, deviceId);
      peer = { ...peer, peer_device_id: deviceId };
      endpoints.set(deviceId, peer);
    }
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

async function probe(group: SyncGroupPayload, wireDeviceId: string, deviceId: string, endpointUrl: string) {
  const response = await lanPeerHttp.fetch(`${endpointUrl}/companion/discovery`, {
    signal: AbortSignal.timeout(2_000)
  });
  if (!response.ok) return null;
  const discovery = await response.json() as Record<string, unknown>;
  if (discovery.group_id !== group.group_id || discovery.provider_device_id !== wireDeviceId ||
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
