import type { SyncGroupPayload } from '../../lib/platform/syncGroupContract.js';
import { syncDeviceForWireId } from '../../lib/platform/syncWireDeviceResolution.js';
import { isDesktopSyncGroupDeviceBlocked } from '../database/syncGroupMemberStateStore.js';

import type { DesktopSyncGroupPeer } from './desktopSyncGroupRoutes.js';

export function routeFromCandidate(
  group: SyncGroupPayload,
  candidate: {
    endpoint_url: string;
    group_id: string;
    provider_device_id: string;
    provider_device_name?: string;
    provider_platform?: string;
  }
): DesktopSyncGroupPeer | null {
  // A device without a row here gets its route from the member state exchange, which names it.
  const known = syncDeviceForWireId(group.devices, candidate.provider_device_id);
  if (!known || candidate.group_id !== group.group_id ||
      isDesktopSyncGroupDeviceBlocked(group.group_id, known.device_identity_key)) return null;
  const remote = known.state === 'active' ? known : undefined;
  return {
    endpoint_url: candidate.endpoint_url,
    group_id: group.group_id,
    local_device_id: group.local_device_identity_key,
    peer_device_id: known.device_identity_key,
    peer_device_name: remote?.device_name ?? candidate.provider_device_name ?? known.device_name,
    peer_platform: remote?.platform ?? candidate.provider_platform ?? 'desktop'
  };
}
