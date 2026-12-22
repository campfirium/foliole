import { replaceDepartedAdoptionProvider } from '../../lib/core/sync/syncGroupAdoptionSource.js';
import { parseSyncGroupMemberState } from '../../lib/platform/syncGroupMemberStateContract.js';
import type { SyncGroupMemberStatePayload } from '../../lib/platform/syncGroupMemberStateContract.js';
import { evaluateSyncProtocolCompatibility } from '../../lib/platform/syncProtocolContract.js';
import { isMobileSyncPlatform } from '../../lib/platform/syncSchedulingPlatform.js';
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';
import { syncMemberStateReplySender } from '../../lib/platform/syncWireDeviceResolution.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import {
  applyDesktopSyncGroupMemberState,
  isDesktopSyncGroupDeviceBlocked,
  loadDesktopSyncGroupMemberState
} from '../database/syncGroupMemberStateStore.js';
import { loadUnreconciledWatchedFolderConflictDecisions } from '../database/watchedFolderConflictDecisions.js';
import { refreshKeepImportMonitorFromSettings } from '../import/keepImportMonitor.js';

import { postDesktopWorkgroupJson } from './desktopSyncGroupHttp.js';
import {
  clearDesktopSyncGroupMemberStateReadiness,
  markDesktopSyncGroupMemberStateReady,
  revokeDesktopSyncGroupMemberStateReadiness
} from './desktopSyncGroupMemberStateReadiness.js';
import { loadDesktopSyncGroupPhoneEndpoints } from './desktopSyncGroupPhoneEndpoints.js';
import { type DesktopSyncGroupPeer, loadDesktopSyncGroupRoutes } from './desktopSyncGroupRoutes.js';
import { loadDesktopWorkgroupKey } from './workgroupKeyStore.js';

export const SYNC_GROUP_MEMBER_STATE_PATH = '/sync-group/member-state';

export function acceptDesktopSyncGroupMemberState(bodyText: string, authenticatedDeviceId: string) {
  const incoming = readCompatibleMemberState(JSON.parse(bodyText), authenticatedDeviceId);
  const applied = applyMemberStateWithDecisionChange(incoming, authenticatedDeviceId);
  updateMemberStateReadiness(incoming, applied, authenticatedDeviceId);
  if (applied.watchedDecisionReceived && !applied.localExited) scheduleWatchedDecisionSync();
  // A phone reporting in is in the foreground, so a replacement of this library with its data can go on.
  if (!applied.localExited) scheduleAdoptionResume(incoming, receivesFromAnother(applied.state, authenticatedDeviceId));
  if (!applied.normalSyncReady && applied.state.restore && !applied.state.restore.applied) {
    scheduleRestoreSync();
  }
  return applied;
}

function updateMemberStateReadiness(incoming: SyncGroupMemberStatePayload,
  applied: ReturnType<typeof applyMemberStateWithDecisionChange>, authenticatedDeviceId: string) {
  const restore = applied.state.restore;
  const canSupplyRestore = Boolean(restore?.applied &&
    restore.event.source_device_identity_key === applied.state.sender_device_identity_key &&
    (incoming.restore === null || (!incoming.restore.applied &&
      restore.event.restore_id === incoming.restore.event.restore_id)));
  if (applied.normalSyncReady) markDesktopSyncGroupMemberStateReady(authenticatedDeviceId, 'normal', incoming);
  else if (canSupplyRestore) markDesktopSyncGroupMemberStateReady(authenticatedDeviceId, 'restore', incoming);
  else revokeDesktopSyncGroupMemberStateReadiness(authenticatedDeviceId);
}

const receivesFromAnother = (local: SyncGroupMemberStatePayload, deviceId: string) =>
  Boolean(local.adopting_from && local.adopting_from !== deviceId);

function scheduleAdoptionResume(incoming: SyncGroupMemberStatePayload, receivesElsewhere: boolean) {
  const deviceId = incoming.sender_device_identity_key;
  void import('./desktopPhoneAdoptionResume.js').then(async ({ schedulePhoneAdoptionResume }) => {
    // This computer dials neither a phone nor a lower-ranked computer by itself, so such a member stands in when it reports.
    const peer = receivesElsewhere && [...loadDesktopSyncGroupRoutes(incoming.group_id),
      ...loadDesktopSyncGroupPhoneEndpoints(incoming.group_id)].find(known => known.peer_device_id === deviceId);
    if (peer && await takeOverAdoption(incoming, peer.endpoint_url) && !isMobileSyncPlatform(peer.peer_platform)) {
      scheduleRestoreSync();
    }
    schedulePhoneAdoptionResume(syncWireDeviceId(deviceId));
  }).catch(error => console.info('[sync-group] receiving the group data will retry', error));
}

function scheduleRestoreSync() {
  setImmediate(() => {
    void import('./desktopMemberSyncCadence.js').then(({ requestDesktopHighValueSync }) =>
      requestDesktopHighValueSync()?.catch(() => undefined));
  });
}

function applyMemberStateWithDecisionChange(
  incoming: SyncGroupMemberStatePayload, authenticatedDeviceId: string
) {
  const before = new Set(loadUnreconciledWatchedFolderConflictDecisions().map((item) => item.decision_id));
  const applied = applyDesktopSyncGroupMemberState(incoming, authenticatedDeviceId);
  const watchedDecisionReceived = loadUnreconciledWatchedFolderConflictDecisions()
    .some((item) => !before.has(item.decision_id));
  return { ...applied, watchedDecisionReceived };
}

function scheduleWatchedDecisionSync() {
  setImmediate(() => {
    void import('./desktopSyncGroupAutoSync.js').then(({ resumeDesktopSyncAfterWatchedDecision }) =>
      resumeDesktopSyncAfterWatchedDecision()).catch((error) => {
      console.info('[sync-group] watched decision sync paused', error);
    });
  });
}

/** Lets this member stand in when the one this computer was joining from is gone; true when it now does. */
async function takeOverAdoption(incoming: SyncGroupMemberStatePayload, endpointUrl: string) {
  return Boolean(await runWithDatabaseConnectionOwner(() => createBetterSqliteDbPort(openDatabaseConnection().sqlite)
    .transaction(tx => replaceDepartedAdoptionProvider(tx, incoming, endpointUrl))));
}

export async function exchangeDesktopSyncGroupMemberState(peer: DesktopSyncGroupPeer, assertCurrent?: () => void) {
  const { result, receivesElsewhere } = await exchangeOnce(peer, assertCurrent);
  // The peer serves this computer only once it has been told that the library now comes from it.
  if (receivesElsewhere && await takeOverAdoption(result.peerState, peer.endpoint_url)) {
    return (await exchangeOnce(peer, assertCurrent)).result;
  }
  return result;
}

async function exchangeOnce(peer: DesktopSyncGroupPeer, assertCurrent?: () => void) {
  const request = await runWithDatabaseConnectionOwner(() => {
    assertCurrent?.();
    const workgroup = loadDesktopWorkgroupKey(peer.group_id);
    if (!workgroup) throw new Error('sync_group_workgroup_key_missing');
    const state = loadDesktopSyncGroupMemberState();
    return {
      body: JSON.stringify(state),
      localLibraryEpoch: state.library_epoch,
      secret: workgroup.group_key
    };
  });
  const payload = await postDesktopWorkgroupJson({
    ...(assertCurrent ? { assertCurrent } : {}),
    body: request.body,
    endpointUrl: peer.endpoint_url,
    groupId: peer.group_id,
    localDeviceId: peer.local_device_id,
    pathWithQuery: SYNC_GROUP_MEMBER_STATE_PATH,
    secret: request.secret
  });
  const { receivesElsewhere, ...result } = await runWithDatabaseConnectionOwner(() => {
    assertCurrent?.();
    const peerDeviceId = syncMemberStateReplySender(peer.peer_device_id, payload);
    const incoming = readCompatibleMemberState(payload, peerDeviceId);
    const applied = applyMemberStateWithDecisionChange(incoming, peerDeviceId);
    const localRestore = applied.state.restore;
    if (localRestore && !localRestore.applied) clearDesktopSyncGroupMemberStateReadiness();
    else updateMemberStateReadiness(incoming, applied, peerDeviceId);
    return {
      receivesElsewhere: receivesFromAnother(applied.state, peerDeviceId),
      localLibraryEpoch: request.localLibraryEpoch,
      peerDeviceId,
      peerState: incoming,
      localExited: applied.localExited,
      normalSyncReady: applied.normalSyncReady && !incoming.adopting_from,
      peerBlocked: isDesktopSyncGroupDeviceBlocked(peer.group_id, peerDeviceId),
      remoteLibraryEpoch: incoming.library_epoch,
      restoreFromPeer: localRestore && !localRestore.applied &&
        incoming.restore?.applied &&
        incoming.restore.event.restore_id === localRestore.event.restore_id &&
        localRestore.event.source_device_identity_key === peerDeviceId
        ? localRestore.event.restore_id : null,
      watchedDecisionReceived: applied.watchedDecisionReceived
    };
  });
  if (result.watchedDecisionReceived && !result.localExited) scheduleWatchedDecisionSync();
  await refreshKeepImportMonitorFromSettings();
  return { result, receivesElsewhere };
}

function readCompatibleMemberState(value: unknown, deviceId: string) {
  try {
    const incoming = parseSyncGroupMemberState(value);
    const compatibility = evaluateSyncProtocolCompatibility(incoming.protocol);
    if (compatibility.status !== 'compatible') {
      throw new Error(`sync_group_peer_incompatible:${compatibility.reason ?? 'unknown'}`);
    }
    return incoming;
  } catch (error) {
    revokeDesktopSyncGroupMemberStateReadiness(deviceId);
    throw error;
  }
}

export async function publishDesktopSyncGroupMemberState(
  peer: DesktopSyncGroupPeer,
  state: SyncGroupMemberStatePayload
) {
  const secret = await runWithDatabaseConnectionOwner(() => {
    const workgroup = loadDesktopWorkgroupKey(peer.group_id);
    if (!workgroup) throw new Error('sync_group_workgroup_key_missing');
    return workgroup.group_key;
  });
  await postDesktopWorkgroupJson({
    body: JSON.stringify(state),
    endpointUrl: peer.endpoint_url,
    groupId: peer.group_id,
    localDeviceId: peer.local_device_id,
    pathWithQuery: SYNC_GROUP_MEMBER_STATE_PATH,
    secret
  });
}
