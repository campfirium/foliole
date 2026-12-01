import { dateAfterSyncGroupRestore } from '../../../../../lib/core/sync/syncGroupRestoreSettlement';
import type { SyncGroupMemberStatePayload } from '../../../../../lib/platform/syncGroupMemberStateContract';
import { syncWireDeviceId } from '../../../../../lib/platform/syncWireDeviceId';
import { loadCompanionDiscoveryCandidates } from '../../companionWorkspaceDiscovery';
import { FolioleCompanionSync, isNativeCompanionNetworkRuntime } from '../../companionWorkspaceRuntimeRepository';
import { companionPeerAdvertisements } from '../companionDesktopDiscoveryWait';
import { acquireCompanionDiscovery } from '../network/companionDiscoveryLease';
import { prepareNativeCompanionWorkgroupRequest } from '../network/signedRequest';

import { loadCompanionSyncGroupMemberState } from './syncGroupMemberStateStore';
import { leaveCompanionSyncGroupDevice, loadCompanionSyncGroup } from './syncGroupStore';

const MEMBER_STATE_PATH = '/sync-group/member-state';
/** How long leaving looks for members; whoever is not found by then is not told. */
const NOTICE_SEARCH_MS = 3000;
/** A native call that never answers must not keep the device in the group. */
const NOTICE_PREPARATION_MS = NOTICE_SEARCH_MS + 1000;
/** A signed request stays sendable for 60 seconds on iOS. */
const NOTICE_SENDABLE_MS = 50_000;

type Notice = { url: string; headers: Record<string, string>; body: string };
type Candidate = ReturnType<typeof companionPeerAdvertisements>[number];
type Group = NonNullable<Awaited<ReturnType<typeof loadCompanionSyncGroup>>>;

/**
 * Leaves the group and tells the members reachable right now. The notices are signed while this device still
 * holds the group key and sent only once it has left, so no member records a departure that did not happen.
 * Telling is best effort: nothing about it can keep the device in the group.
 */
export async function leaveCompanionSyncGroupAndNotify() {
  const notices: Notice[] = [];
  const startedAt = Date.now();
  await withinPreparationTime(prepareDepartureNotices(notices));
  const ready = [...notices];
  await leaveCompanionSyncGroupDevice();
  if (Date.now() - startedAt < NOTICE_SENDABLE_MS) sendDepartureNotices(ready);
}

function withinPreparationTime(work: Promise<void>) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(resolve, NOTICE_PREPARATION_MS);
    void work.catch(skipNotice).finally(() => { clearTimeout(timer); resolve(); });
  });
}

function skipNotice(error: unknown) {
  console.info('[sync-group] departure notice skipped', error);
}

async function prepareDepartureNotices(notices: Notice[]) {
  if (!isNativeCompanionNetworkRuntime()) return;
  const group = await loadCompanionSyncGroup();
  if (!group || !group.devices.some(device => device.device_identity_key !== group.local_device_identity_key)) return;
  const participation = await FolioleCompanionSync.loadSyncParticipationState();
  if (!participation.sync_enabled || participation.sync_paused) return;
  const body = JSON.stringify(departedState(await loadCompanionSyncGroupMemberState(), new Date().toISOString()));
  const seen = new Set<string>();
  let searching = true;
  const release = await acquireCompanionDiscovery(event => {
    for (const candidate of companionPeerAdvertisements(event, group.group_id)) {
      if (!searching || seen.has(candidate.endpoint_url)) continue;
      seen.add(candidate.endpoint_url);
      void prepareNotice(group, candidate, body)
        .then(notice => { if (notice && searching) notices.push(notice); }).catch(skipNotice);
    }
  });
  try {
    await new Promise<void>(resolve => setTimeout(resolve, NOTICE_SEARCH_MS));
  } finally {
    searching = false;
    await release();
  }
}

async function prepareNotice(group: Group, candidate: Candidate, body: string): Promise<Notice | null> {
  const [found] = await loadCompanionDiscoveryCandidates([{ endpointUrl: candidate.endpoint_url,
    protocolTxt: candidate.protocol_txt ?? null, source: candidate.source }]);
  const local = group.local_device_identity_key;
  if (!found || found.compatibility.status !== 'compatible' || found.discovery.group_id !== group.group_id
      || [local, syncWireDeviceId(local)].includes(found.discovery.provider_device_id)) return null;
  const request = await prepareNativeCompanionWorkgroupRequest({
    bodyText: body, endpointUrl: found.endpointUrl, method: 'POST', pathWithQuery: MEMBER_STATE_PATH
  });
  return { ...request, url: `${found.endpointUrl}${MEMBER_STATE_PATH}` };
}

/** This device's own member state as it reads once it has left. */
function departedState(state: SyncGroupMemberStatePayload, now: string): SyncGroupMemberStatePayload {
  const local = state.sender_device_identity_key;
  const event = state.restore?.event;
  // Others give up waiting for this device's restore only when its departure reads as following it.
  const leftAt = dateAfterSyncGroupRestore(now,
    event?.source_device_identity_key === local ? event.restored_at : undefined);
  return { ...state, devices: state.devices.map(device => device.device_identity_key === local
    ? { ...device, state: 'left', left_at: leftAt, updated_at: now } : device) };
}

function sendDepartureNotices(notices: Notice[]) {
  for (const notice of notices) {
    // Android cannot read the reply without the group key; the member has the request by then.
    void FolioleCompanionSync.desktopHttpRequest({ ...notice, method: 'POST' }).catch(() => undefined);
  }
}
