import { SYNC_PRIORITY_TIER, selectSyncUpstream } from '../../../../../lib/core/sync/syncPriority.js';
import type { CompanionWorkspaceVersionPayload } from '../../../../../lib/platform/nativeCompanionSyncContract';
import { isMobileSyncPlatform } from '../../../../../lib/platform/syncSchedulingPlatform.js';
import { syncWireDeviceId } from '../../../../../lib/platform/syncWireDeviceId.js';
import { syncDeviceForWireId } from '../../../../../lib/platform/syncWireDeviceResolution.js';
import { discoverCompanionDesktops, type CompanionDiscoveryOptions } from '../../companionWorkspaceDiscovery';
import {
  FolioleCompanionSync,
  isNativeCompanionNetworkRuntime,
  normalizeEndpointUrl,
  WORKSPACE_VERSION_PATH
} from '../../companionWorkspaceRuntimeRepository';
import { loadCompanionPendingRestoreSource } from '../sync/syncGroupMemberStateStore';
import { loadCompanionSyncGroup } from '../sync/syncGroupStore';

import { companionDesktopSessionTarget } from './companionDesktopSession.js';
import { createSignedRequestHeaders } from './signedRequest';

export interface CompanionWorkspaceSyncTarget {
  platform?: string;
  deviceId?: string;
  deviceName?: string;
  endpointUrl: string;
  groupId?: string;
  protocolVersion?: number;
  protocolIncompatible?: boolean;
}

export async function bindCompanionWorkspaceSyncTarget(target: CompanionWorkspaceSyncTarget) {
  const group = await loadCompanionSyncGroup();
  if (target.groupId && group?.group_id !== target.groupId) throw new Error('sync_group_identity_mismatch');
}

type CompanionDiscoveredDevice = Awaited<ReturnType<typeof discoverCompanionDesktops>>[number];

/** A phone syncs only with its upstream: the highest-priority reachable device above it, the rule every device follows.
 * Desktops outrank phones, so another phone is the upstream only while no desktop is reachable. A group overwrite can
 * be received only from the computer that made it, so that computer comes first until then. */
function selectCompanionUpstream(localWireId: string, sourceWireId: string | null, matches: CompanionDiscoveredDevice[]) {
  const restoreSource = matches.find(match => match.discovery.provider_device_id === sourceWireId
    && !isMobileSyncPlatform(match.discovery.provider_platform ?? ''));
  return restoreSource ?? selectSyncUpstream({ tier: SYNC_PRIORITY_TIER.mobile, deviceId: localWireId }, matches,
    match => ({ tier: isMobileSyncPlatform(match.discovery.provider_platform ?? '') ? SYNC_PRIORITY_TIER.mobile
      : match.discovery.foreground ? SYNC_PRIORITY_TIER.foregroundDesktop : SYNC_PRIORITY_TIER.desktop,
    deviceId: match.discovery.provider_device_id }));
}

export async function resolveReachableCompanionWorkspaceSyncEndpoints(
  endpointUrl: string,
  options: CompanionDiscoveryOptions & { mobilePeersOnly?: boolean; manual?: boolean;
    onNoOtherMembers?(): void; onSessionReused?(): void } = {}
): Promise<CompanionWorkspaceSyncTarget[]> {
  const normalized = normalizeEndpointUrl(endpointUrl);
  const group = await loadCompanionSyncGroup().catch(() => null);
  if (!isNativeCompanionNetworkRuntime()) return [{ endpointUrl: normalized }];
  if (!group) return [];
  const pendingSource = options.mobilePeersOnly ? null
    : await loadCompanionPendingRestoreSource(group.group_id).catch(() => null);
  const sourceWireId = pendingSource ? syncWireDeviceId(pendingSource) : null;
  const active = companionDesktopSessionTarget(group.group_id);
  if (active && !options.mobilePeersOnly
    && (!sourceWireId || active.deviceId === pendingSource || active.deviceId === sourceWireId)) {
    options.onSessionReused?.();
    return [active];
  }
  const discovered = await discoverCompanionDesktops(normalized, {
    // A fast search stops at the first computer that answers, which may not be the one that made the overwrite.
    ...options, fastDesktop: !options.mobilePeersOnly && !sourceWireId, requiredGroupId: group.group_id
  });
  const localWireId = syncWireDeviceId(group.local_device_identity_key);
  const matches = discovered.filter((candidate) => {
    return candidate.compatibility.status === 'compatible'
      && candidate.discovery.group_id === group.group_id
      && candidate.discovery.provider_device_id !== localWireId;
  });
  if (matches.length === 0 && options.mobilePeersOnly) return [];
  // A group that holds only this device has nobody to be found; that is not a failed search.
  if (matches.length === 0 && group.devices?.length === 1
    && group.devices[0]?.device_identity_key === group.local_device_identity_key) {
    options.onNoOtherMembers?.();
    return [];
  }
  if (matches.length === 0) {
    const incompatible = discovered.some((candidate) => candidate.compatibility.status === 'incompatible'
      && candidate.discovery.group_id === group.group_id);
    throw new Error(incompatible ? 'discovery_incompatible' : 'discovery_no_devices');
  }
  const incompatiblePeers = discovered.filter(candidate => candidate.compatibility.status === 'incompatible'
    && candidate.discovery.group_id === group.group_id
    && candidate.discovery.provider_device_id !== localWireId);
  const upstream = selectCompanionUpstream(localWireId, sourceWireId, matches);
  const selected = upstream && !isMobileSyncPlatform(upstream.discovery.provider_platform ?? '') ? upstream : null;
  // A manual round on the highest phone has nobody above it, so it reaches the phones below instead.
  const targets = upstream && (!options.mobilePeersOnly || !selected) ? [upstream]
    : !upstream && options.manual ? matches.filter(match => isMobileSyncPlatform(match.discovery.provider_platform ?? ''))
      : [];
  const incompatibleTargets = incompatiblePeers.filter(match => (!selected && !options.mobilePeersOnly)
    || isMobileSyncPlatform(match.discovery.provider_platform ?? ''));
  return [...targets, ...incompatibleTargets].map((match) => {
    // Without a device row the wire ID stands in until the member state reply names the device.
    const known = syncDeviceForWireId(group.devices ?? [], match.discovery.provider_device_id);
    return { deviceId: known?.device_identity_key ?? match.discovery.provider_device_id, platform: match.discovery.provider_platform,
      deviceName: match.discovery.provider_device_name ?? known?.device_name
        ?? match.discovery.provider_device_id,
      endpointUrl: match.endpointUrl, groupId: group.group_id,
      ...(match.compatibility.status === 'incompatible' ? { protocolIncompatible: true } : {}),
      ...(match.compatibility.negotiated_version
        ? { protocolVersion: match.compatibility.negotiated_version }
        : {}) };
  });
}

export async function resolveReachableCompanionWorkspaceSyncEndpoint(
  endpointUrl: string,
  options: CompanionDiscoveryOptions & { mobilePeersOnly?: boolean; onSessionReused?(): void } = {}
) {
  return (await resolveReachableCompanionWorkspaceSyncEndpoints(endpointUrl, options))[0]?.endpointUrl
    ?? normalizeEndpointUrl(endpointUrl);
}

export async function loadCompanionWorkspaceVersion(endpointUrl: string) {
  const normalized = normalizeEndpointUrl(endpointUrl);
  const headers = await createSignedRequestHeaders({
    endpointUrl: normalized, method: 'GET', pathWithQuery: WORKSPACE_VERSION_PATH
  });
  if (isNativeCompanionNetworkRuntime()) {
    const response = await FolioleCompanionSync.desktopHttpRequest({
      headers, method: 'GET', url: `${normalized}${WORKSPACE_VERSION_PATH}`
    });
    if (response.status >= 400) throw new Error(`Sync source returned ${response.status}.`);
    return JSON.parse(response.body) as CompanionWorkspaceVersionPayload;
  }
  const response = await fetch(`${normalized}${WORKSPACE_VERSION_PATH}`, { headers });
  if (!response.ok) throw new Error(`Sync source returned ${response.status}.`);
  return await response.json() as CompanionWorkspaceVersionPayload;
}
