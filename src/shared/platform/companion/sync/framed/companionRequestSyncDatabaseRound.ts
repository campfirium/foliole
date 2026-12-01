import { watchSyncPriorityRequests } from '../../../../../../lib/core/sync/attachmentWorkBudget.js';
import { FRAMED_SYNC_PROTOCOL_VERSION } from '../../../../../../lib/core/sync/framedSyncContract.js';
import { readFramedSyncOverwriteInventory } from '../../../../../../lib/core/sync/framedSyncInventoryRead.js';
import { withRequestSyncAttachmentPreparation } from '../../../../../../lib/core/sync/requestSyncAttachmentPreparation.js';
import { transferRequestSyncBatch } from '../../../../../../lib/core/sync/requestSyncBatchExchange.js';
import { exchangeRequestSyncInventory } from '../../../../../../lib/core/sync/requestSyncDatabaseExchange.js';
import { runRequestSyncDatabaseRound, type RequestSyncDatabaseRoundPort } from '../../../../../../lib/core/sync/requestSyncDatabaseRound.js';
import type { RequestSyncDatabaseHost } from '../../../../../../lib/core/sync/requestSyncObjectEndpoint.js';
import { runRequestSyncOverwriteRound } from '../../../../../../lib/core/sync/requestSyncOverwriteRound.js';
import type { RequestSyncPeerRound } from '../../../../../../lib/core/sync/requestSyncPeerRound.js';
import { requestSyncPerformance } from '../../../../../../lib/core/sync/requestSyncPerformance.js';
import { loadSyncGroupLocalAdoption } from '../../../../../../lib/core/sync/syncGroupLocalAdoption.js';
import { loadSyncGroupOverwriteProgress, prepareSyncGroupOverwrite } from '../../../../../../lib/core/sync/syncGroupOverwriteProgress.js';
import { updateSyncUnsyncedItems } from '../../../../../../lib/core/sync/syncUnsyncedItems';
import { tryCaptureWebDavRelayCleanup } from '../../../../../../lib/core/sync/webDavRelayCollectionCleanup.js';
import { captureWebDavRelayLanBaseline } from '../../../../../../lib/core/sync/webDavRelayLanBaseline.js';
import type { SyncGroupMemberStatePayload } from '../../../../../../lib/platform/syncGroupMemberStateContract.js';
import type { CompanionDesktopSyncProgress } from '../../../companionDesktopSyncTypes.js';
import { withCompanionForegroundTimeMaintenance } from '../../runtime/companionForegroundTime.js';
import { captureCompanionWebDavRelayCleanup } from '../companionWebDavRelayCleanup.js';
import { loadCompanionWebDavRelay } from '../companionWebDavRelayStore.js';
import { loadCurrentCredential } from '../syncGroupProviderCredentialStore.js';

import { createLargeRoundBackgroundWork } from './companionLargeRoundBackgroundWork.js';
import { createReceiveProgress } from './companionPullReceiveProgress.js';
import { currentCompanionRequestSyncDatabaseHost } from './companionRequestSyncDatabaseHost.js';
import { createCompanionRequestSyncExchange } from './companionRequestSyncExchange.js';
import { afterCompanionRequestSyncRounds, withCompanionRequestSyncLifecycle } from './companionRequestSyncLifecycle.js';
import { createSyncDeliveredObjects } from './companionSyncTypeCounts.js';

type RoundInput = {
  endpointUrl: string;
  groupId: string;
  localLibraryEpoch: string;
  peerState: SyncGroupMemberStatePayload;
  restoreId?: string;
  signal?: AbortSignal;
  peerRound?: RequestSyncPeerRound;
  reportObjectError: RequestSyncDatabaseRoundPort['reportObjectError'];
  onProgress?(progress: CompanionDesktopSyncProgress): void;
  large?: ReturnType<typeof createLargeRoundBackgroundWork>;
};

export function runCompanionRequestSyncDatabaseRound(input: RoundInput) {
  return withCompanionRequestSyncLifecycle(async signal => {
    const large = createLargeRoundBackgroundWork();
    // The rest of the same sync, such as resources and adoption completion, keeps the work too.
    try { return await runRound({ ...input, signal, large }); } finally { afterCompanionRequestSyncRounds(large.release); }
  }, input.signal);
}

async function runRound(input: RoundInput) {
  const host = await currentCompanionRequestSyncDatabaseHost();
  return withRequestSyncAttachmentPreparation(host, input.signal,
    prepared => runPreparedRound(prepared, input, host.withDeferredNodePriorities));
}

type WithDeferredNodePriorities = <T>(run: () => Promise<T>) => Promise<T>;

async function runPreparedRound(host: RequestSyncDatabaseHost, input: RoundInput, withDeferredNodePriorities: WithDeferredNodePriorities) {
  const credential = await loadCurrentCredential({ group_id: input.groupId });
  const adoption = await host.readSnapshot(loadSyncGroupLocalAdoption, input.signal);
  const peerDeviceId = input.peerState.sender_device_identity_key;
  if (adoption && (adoption.groupId !== input.groupId || adoption.providerDeviceId !== peerDeviceId)) {
    throw new Error('sync_group_local_adoption_source_mismatch');
  }
  const overwriteId = adoption?.libraryEpoch ?? input.restoreId;
  const context = { groupId: input.groupId, protocolVersion: FRAMED_SYNC_PROTOCOL_VERSION,
    initiatorDeviceId: credential.device_id, initiatorLibraryEpoch: overwriteId ?? input.localLibraryEpoch,
    responderDeviceId: peerDeviceId, responderLibraryEpoch: input.peerState.library_epoch } as const;
  const encodedKey = credential.workgroup_key.replaceAll('-', '+').replaceAll('_', '/');
  const groupKey = Uint8Array.from(atob(encodedKey), character => character.charCodeAt(0));
  const exchange = createCompanionRequestSyncExchange(host, { context, groupKey,
    ...(input.peerRound ? { peerRound: input.peerRound } : {}),
    endpointUrl: input.endpointUrl, ...(input.signal ? { signal: input.signal } : {}) });
  const progress = { groupId: context.groupId, overwriteId: overwriteId ?? '', providerDeviceId: peerDeviceId,
    providerLibraryEpoch: context.responderLibraryEpoch, receiverDeviceId: context.initiatorDeviceId,
    receiverLibraryEpoch: context.initiatorLibraryEpoch };
  let receivingOverwrite = Boolean(overwriteId);
  const { received, sent, add: recordDelivered, typeCounts } = createSyncDeliveredObjects();
  const receiveProgress = createReceiveProgress(overwriteId, input.onProgress, () => receivingOverwrite);
  let workspaceChanged = Boolean(overwriteId);
  const port: RequestSyncDatabaseRoundPort = {
    exchangeInventory: async (includeAdoptionParents) => input.large!.inventory(receiveProgress.inventory(await exchangeRequestSyncInventory(host, exchange, receivingOverwrite
      ? await host.readSnapshot(db => readFramedSyncOverwriteInventory(db, { groupId: context.groupId,
        protocolVersion: context.protocolVersion, senderDeviceId: peerDeviceId,
        senderLibraryEpoch: context.responderLibraryEpoch, receiverDeviceId: context.initiatorDeviceId,
        receiverLibraryEpoch: context.initiatorLibraryEpoch }), input.signal) : undefined, includeAdoptionParents))),
    transferObjects: async differences => {
      const results = await transferRequestSyncBatch(host, exchange, differences, { peerState: input.peerState,
        ...(requestSyncPerformance && adoption ? { performanceStage: receivingOverwrite ? 'adoption' : 'followup' } : {}) });
      for (const [index, result] of results.entries()) if (!result.error) {
        recordDelivered(differences[index]!, result.globalId);
        workspaceChanged ||= differences[index]!.direction === 'remote_to_local' && result.objectType !== 'foreground_source';
      }
      receiveProgress.received(received.size);
      input.large!.transferred(results.length);
      return results;
    },
    recordUnsynced: update => updateSyncUnsyncedItems(host, peerDeviceId, update),
    reportObjectError: input.reportObjectError,
    watchLocalChanges: watchSyncPriorityRequests
  };
  if (!overwriteId) return completeDatabaseRound(host, port, input, context, withDeferredNodePriorities,
    { received, sent, typeCounts, workspaceChanged: () => workspaceChanged });
  let result = await withCompanionForegroundTimeMaintenance(async () => {
    await host.write(db => prepareSyncGroupOverwrite(db, progress));
    return runRequestSyncOverwriteRound(host, progress, port, input.signal);
  }, async () => !await host.readSnapshot(loadSyncGroupOverwriteProgress));
  if (result.complete && adoption) {
    receivingOverwrite = false;
    const continuation = await runRequestSyncDatabaseRound(port, input.signal);
    requestSyncPerformance?.markAdoption('adoption_followup_finished');
    result = { ...continuation, transferred: result.transferred + continuation.transferred,
      madeProgress: result.madeProgress || continuation.madeProgress };
  }
  return { ...result, ...typeCounts(), received: [...received], sent: [...sent], workspaceChanged };
}

async function completeDatabaseRound(host: RequestSyncDatabaseHost, port: RequestSyncDatabaseRoundPort,
  input: RoundInput, context: Parameters<typeof captureWebDavRelayLanBaseline>[2],
  withDeferredNodePriorities: WithDeferredNodePriorities,
  scope: { received: Set<string>; sent: Set<string>; typeCounts(): { receivedByType: Record<string, number>; sentByType: Record<string, number> };
    workspaceChanged(): boolean }) {
  const { signal, peerRound } = input;
  const confirmBaseline = await captureWebDavRelayLanBaseline(host, await loadCompanionWebDavRelay(), context, 'initiator', signal);
  if (peerRound) {
    if (confirmBaseline) peerRound.confirmRelayAttachment = confirmBaseline.confirmAttachment;
    const cleanup = await tryCaptureWebDavRelayCleanup(() =>
      captureCompanionWebDavRelayCleanup(host, context, 'initiator', peerRound.lease.signal));
    if (cleanup) peerRound.relayCleanup = cleanup;
  }
  const result = await withDeferredNodePriorities(() => runRequestSyncDatabaseRound(port, signal));
  if (result.complete) {
    await confirmBaseline?.();
    if (peerRound) peerRound.databaseConfirmed = true;
    await host.databaseRoundCompleted?.();
  }
  return { ...result, ...scope.typeCounts(), received: [...scope.received], sent: [...scope.sent], workspaceChanged: scope.workspaceChanged() };
}
