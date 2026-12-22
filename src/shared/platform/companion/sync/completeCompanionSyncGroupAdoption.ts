import { replaceDepartedAdoptionProvider } from '../../../../../lib/core/sync/syncGroupAdoptionSource';
import { loadSyncGroupLocalAdoption, type SyncGroupLocalAdoption } from '../../../../../lib/core/sync/syncGroupLocalAdoption';
import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../../../../lib/platform/syncProtocolContract.js';
import { isMobileSyncPlatform } from '../../../../../lib/platform/syncSchedulingPlatform.js';
import { syncWireDeviceId } from '../../../../../lib/platform/syncWireDeviceId.js';
import type { CompanionDesktopSyncOptions } from '../../companionDesktopSyncTypes';
import { discoverCompanionDesktops } from '../../companionWorkspaceDiscovery';
import { exchangeCompanionSyncGroupMemberState } from '../network/companionSyncGroupMemberState';
import { getIosCompanionDatabaseOwner } from '../runtime/iosCompanionDatabaseBootstrap';

import { measureCompanionAdoption } from './companionAdoptionPerformance';
import { syncCompanionIdentityObjects } from './syncGroupIdentityCompanionResult';
import { ensureCompanionSyncGroupDataOwner } from './syncGroupProviderDataOwner';

export async function completeCompanionSyncGroupAdoption(
  options: Pick<CompanionDesktopSyncOptions, 'onProgress' | 'onObjectRejection'> = {}
): Promise<void> {
  const adoption = await getIosCompanionDatabaseOwner().read(loadSyncGroupLocalAdoption);
  if (!adoption) return;
  await ensureCompanionSyncGroupDataOwner();
  const { endpointUrl, peerLibraryEpoch, providerDeviceId } = await meetProvider(adoption)
    .catch(async (error: unknown) => {
      const replaced = await findStandIn(adoption).catch(() => null);
      if (!replaced) throw error;
      return meetProvider(replaced);
    });
  const receiveOptions = { ...options, framedPeer: {
    deviceId: providerDeviceId, libraryEpoch: peerLibraryEpoch,
    protocolVersion: CURRENT_SYNC_PROTOCOL_DESCRIPTOR.version
  } };
  const label = import.meta.env.VITE_FOLIOLE_ADOPTION_PERFORMANCE_LABEL;
  if (label) await measureCompanionAdoption(label, () => syncCompanionIdentityObjects(endpointUrl, receiveOptions));
  else await syncCompanionIdentityObjects(endpointUrl, receiveOptions);
}

async function meetProvider(adoption: SyncGroupLocalAdoption) {
  const endpointUrl = await currentProviderEndpoint(adoption);
  const state = await exchangeCompanionSyncGroupMemberState({ endpointUrl,
    deviceId: adoption.providerDeviceId, groupId: adoption.groupId });
  const { peerLibraryEpoch } = state;
  if (state.localExited || state.peerRemoved || !state.normalSyncReady || !peerLibraryEpoch) {
    throw new Error('sync_group_local_adoption_source_unavailable');
  }
  return { endpointUrl, peerLibraryEpoch, providerDeviceId: adoption.providerDeviceId };
}

/** A provider that does not answer may have left or been removed; only another member can tell, and then stands in. */
async function findStandIn(adoption: SyncGroupLocalAdoption) {
  const found = await discoverCompanionDesktops(adoption.endpointUrl, { requiredGroupId: adoption.groupId });
  for (const { discovery, endpointUrl } of found) {
    const deviceId = discovery.provider_device_id;
    if (!deviceId || deviceId === syncWireDeviceId(adoption.providerDeviceId)) continue;
    const { peerState } = await exchangeCompanionSyncGroupMemberState({ endpointUrl, deviceId, groupId: adoption.groupId })
      .catch(() => ({ peerState: null }));
    const replaced = peerState && await getIosCompanionDatabaseOwner().runWriter(
      db => db.transaction(tx => replaceDepartedAdoptionProvider(tx, peerState, endpointUrl)), { kind: 'business' });
    if (replaced) return replaced;
  }
  return null;
}

/**
 * A phone that provides the group can come back on another address, so find it again by its identity
 * rather than only by the address kept when joining.
 */
async function currentProviderEndpoint(adoption: SyncGroupLocalAdoption) {
  if (!isMobileSyncPlatform(adoption.providerPlatform)) return adoption.endpointUrl;
  const found = await discoverCompanionDesktops(adoption.endpointUrl, { requiredGroupId: adoption.groupId })
    .catch(() => []);
  return found.find(candidate => candidate.discovery.provider_device_id === syncWireDeviceId(adoption.providerDeviceId))
    ?.endpointUrl ?? adoption.endpointUrl;
}
