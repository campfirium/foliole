import { FRAMED_SYNC_PROTOCOL_VERSION } from '../../lib/core/sync/framedSyncContract.js';
import { readFramedSyncOverwriteInventory } from '../../lib/core/sync/framedSyncInventoryRead.js';
import { withRequestSyncAttachmentPreparation } from '../../lib/core/sync/requestSyncAttachmentPreparation.js';
import { transferRequestSyncBatch } from '../../lib/core/sync/requestSyncBatchExchange.js';
import { runRequestSyncDatabaseRound } from '../../lib/core/sync/requestSyncDatabaseRound.js';
import { runRequestSyncOverwriteRound } from '../../lib/core/sync/requestSyncOverwriteRound.js';
import type { RequestSyncPeerRound } from '../../lib/core/sync/requestSyncPeerRound.js';
import { loadSyncGroupLocalAdoption } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { loadSyncGroupOverwriteProgress } from '../../lib/core/sync/syncGroupOverwriteProgress.js';
import { updateSyncUnsyncedItems } from '../../lib/core/sync/syncUnsyncedItems.js';
import { tryCaptureWebDavRelayCleanup } from '../../lib/core/sync/webDavRelayCollectionCleanup.js';
import { captureWebDavRelayLanBaseline } from '../../lib/core/sync/webDavRelayLanBaseline.js';
import type { SyncGroupMemberStatePayload } from '../../lib/platform/syncGroupMemberStateContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { withDesktopForegroundTimeMaintenance } from '../database/foregroundTimeMaintenance.js';
import { appendMainProcessDiagnosticLog } from '../diagnostics/mainProcessDiagnostics.js';

import { createDesktopRequestSyncDatabaseHost } from './desktopRequestSyncDatabaseHost.js';
import { createDesktopRequestSyncExchange } from './desktopRequestSyncExchange.js';
import { exchangeDesktopRequestSyncInventory } from './desktopRequestSyncInventoryHttp.js';
import { prepareDesktopRequestSyncOverwrite } from './desktopRequestSyncOverwrite.js';
import { notifyDesktopSyncGroupOverviewChanged } from './desktopSyncGroupOverviewNotifier.js';
import type { DesktopSyncGroupPeer } from './desktopSyncGroupRoutes.js';
import { captureDesktopWebDavRelayCleanup } from './desktopWebDavRelayCleanup.js';
import { loadDesktopWebDavRelayForLanRound } from './desktopWebDavRelaySettings.js';
import { loadDesktopWorkgroupKey } from './workgroupKeyStore.js';

export async function runDesktopRequestSyncDatabaseRound(input: {
  peer: DesktopSyncGroupPeer;
  localLibraryEpoch: string;
  remoteLibraryEpoch: string;
  peerState: SyncGroupMemberStatePayload;
  restoreId?: string;
  signal?: AbortSignal;
  peerRound?: RequestSyncPeerRound;
}) {
  const runtime = await runWithDatabaseConnectionOwner(() => {
    const key = loadDesktopWorkgroupKey(input.peer.group_id);
    if (!key) throw new Error('sync_group_workgroup_key_missing');
    return { databasePath: openDatabaseConnection().dbPath, groupSecret: key.group_key };
  });
  return withRequestSyncAttachmentPreparation(createDesktopRequestSyncDatabaseHost(runtime.databasePath), input.signal,
    host => runPreparedRound(host, runtime, input));
}

async function runPreparedRound(host: import('../../lib/core/sync/requestSyncObjectEndpoint.js').RequestSyncDatabaseHost,
  runtime: { databasePath: string; groupSecret: string }, input: Parameters<typeof runDesktopRequestSyncDatabaseRound>[0]) {
  const adoption = await host.readSnapshot(loadSyncGroupLocalAdoption);
  if (adoption && (adoption.groupId !== input.peer.group_id || adoption.providerDeviceId !== input.peer.peer_device_id)) {
    throw new Error('sync_group_local_adoption_source_mismatch');
  }
  const overwriteId = adoption?.libraryEpoch ?? input.restoreId;
  const context = { groupId: input.peer.group_id, protocolVersion: FRAMED_SYNC_PROTOCOL_VERSION,
    initiatorDeviceId: input.peer.local_device_id, initiatorLibraryEpoch: overwriteId ?? input.localLibraryEpoch,
    responderDeviceId: input.peer.peer_device_id, responderLibraryEpoch: input.remoteLibraryEpoch } as const;
  const exchange = { context, endpointUrl: input.peer.endpoint_url, groupSecret: runtime.groupSecret,
    groupKey: new Uint8Array(Buffer.from(runtime.groupSecret, 'base64url')),
    ...(input.peerRound ? { peerRound: input.peerRound } : {}),
    ...(input.signal ? { signal: input.signal } : {}) };
  const port: import('../../lib/core/sync/requestSyncDatabaseRound.js').RequestSyncDatabaseRoundPort = {
    exchangeInventory: async (includeAdoptionParents) => exchangeDesktopRequestSyncInventory(host, { ...exchange,
      ...(includeAdoptionParents ? { includeAdoptionParents } : {}),
      ...(overwriteId ? { localInventory: await host.readSnapshot(db => readFramedSyncOverwriteInventory(db, {
        groupId: context.groupId, protocolVersion: context.protocolVersion, senderDeviceId: context.responderDeviceId,
        senderLibraryEpoch: context.responderLibraryEpoch, receiverDeviceId: context.initiatorDeviceId,
        receiverLibraryEpoch: context.initiatorLibraryEpoch
      }), input.signal) } : {}) }),
    transferObjects: differences => transferRequestSyncBatch(host, createDesktopRequestSyncExchange(exchange),
      differences, { peerState: input.peerState }),
    recordUnsynced: async update => {
      if (await updateSyncUnsyncedItems(host, input.peer.peer_device_id, update)) notifyDesktopSyncGroupOverviewChanged();
    },
    reportObjectError: (difference, error) => appendMainProcessDiagnosticLog('request_sync_object_rejected', {
      objectId: difference.globalId, objectType: difference.objectType,
      sourceDeviceId: difference.direction === 'local_to_remote' ? input.peer.local_device_id : input.peer.peer_device_id,
      error
    })
  };
  if (!overwriteId) {
    const binding = process.platform === 'darwin' ? await runWithDatabaseConnectionOwner(() =>
      loadDesktopWebDavRelayForLanRound(context.groupId, context.responderDeviceId)) : undefined;
    const confirmBaseline = await captureWebDavRelayLanBaseline(host, binding, context, 'initiator', input.signal);
    const { peerRound } = input;
    if (peerRound && confirmBaseline) peerRound.confirmRelayAttachment = confirmBaseline.confirmAttachment;
    if (binding && peerRound) {
      const cleanup = await tryCaptureWebDavRelayCleanup(() =>
        captureDesktopWebDavRelayCleanup(host, context, 'initiator', peerRound.lease.signal));
      if (cleanup) peerRound.relayCleanup = cleanup;
    }
    const result = await runRequestSyncDatabaseRound(port, input.signal);
    if (result.complete) {
      if (await confirmBaseline?.()) notifyDesktopSyncGroupOverviewChanged();
      if (input.peerRound) input.peerRound.databaseConfirmed = true;
      await host.databaseRoundCompleted?.();
    }
    return result;
  }
  const progress = { groupId: context.groupId, overwriteId, providerDeviceId: context.responderDeviceId,
    providerLibraryEpoch: context.responderLibraryEpoch, receiverDeviceId: context.initiatorDeviceId,
    receiverLibraryEpoch: context.initiatorLibraryEpoch };
  return withDesktopForegroundTimeMaintenance(async () => {
    await prepareDesktopRequestSyncOverwrite(host, progress, input.restoreId);
    return wholeRound(await runRequestSyncOverwriteRound(host, progress, port, input.signal));
  }, async () => !await host.readSnapshot(loadSyncGroupOverwriteProgress));
}

/** Receiving may end with items left out; such a round must not count as holding everything the peer has. */
function wholeRound<T extends { complete: boolean; pending: number }>(result: T) {
  return { ...result, complete: result.complete && result.pending === 0 };
}
