import type { DbPort } from './dbPort.js';
import { FRAMED_SYNC_PROTOCOL_VERSION } from './framedSyncContract.js';
import { compareFramedSyncDatabaseInventories } from './framedSyncDatabaseDifference.js';
import { readFramedSyncOverwriteInventory } from './framedSyncInventoryRead.js';
import { orderAdoptionPulls } from './requestSyncAdoptionOrder.js';
import { deliverRequestSyncDatabaseDifferences, type RequestSyncDatabaseRoundPort } from './requestSyncDatabaseRound.js';
import { analyzeRequestSyncInventories } from './requestSyncInventoryAnalysis.js';
import type { RequestSyncDatabaseHost } from './requestSyncObjectEndpoint.js';
import { holdBackUnreadyNodes, overwriteGaps } from './requestSyncOverwriteGaps.js';
import { requestSyncPerformance } from './requestSyncPerformance.js';
import { requestSyncRoundUnsynced, type RequestSyncRejections } from './requestSyncRoundUnsynced.js';
import { coverAdoptedSyncGroupLibrary, coverRestoredSyncGroupLibrary,
  staysCurrentWithoutSyncGroupCoverage } from './syncGroupCoverageStore.js';
import { finishSyncGroupLocalAdoption, loadSyncGroupLocalAdoption, SYNC_GROUP_LOCAL_ADOPTION_KEY } from './syncGroupLocalAdoption.js';
import { assertSyncGroupOverwriteInbound, finishSyncGroupOverwriteProgress, SYNC_GROUP_OVERWRITE_PROGRESS_KEY,
  type SyncGroupOverwriteProgress } from './syncGroupOverwriteProgress.js';
import { loadLatestSyncGroupRestoreEvent, markSyncGroupRestoreApplied } from './syncGroupRestoreEvents.js';

const FIRST_ADOPTION_PULL_TARGET_MS = 3000;

/** A prepared business recovery accepts only its fixed source and never sends local differences. */
export async function runRequestSyncOverwriteRound(host: RequestSyncDatabaseHost,
  progress: SyncGroupOverwriteProgress, port: RequestSyncDatabaseRoundPort, signal?: AbortSignal) {
  const context = { groupId: progress.groupId, protocolVersion: FRAMED_SYNC_PROTOCOL_VERSION,
    senderDeviceId: progress.providerDeviceId, senderLibraryEpoch: progress.providerLibraryEpoch,
    receiverDeviceId: progress.receiverDeviceId, receiverLibraryEpoch: progress.receiverLibraryEpoch } as const;
  const isAdoption = await host.readSnapshot(async db => {
    if (!await assertSyncGroupOverwriteInbound(db, context)) throw new Error('sync_group_overwrite_missing');
    return Boolean(await loadSyncGroupLocalAdoption(db));
  }, signal);
  const inventories = await port.exchangeInventory(isAdoption);
  const differences = compareFramedSyncDatabaseInventories(inventories)
    .filter(difference => difference.direction === 'remote_to_local');
  // Recovery dependencies are also restricted to the chosen source.
  const delivery = { ...port, transferObjects: holdBackUnreadyNodes(port.transferObjects),
    ...(isAdoption ? { pullTargetMs: FIRST_ADOPTION_PULL_TARGET_MS } : {}) };
  const rejected: RequestSyncRejections = new Map();
  const round = { rejected, ...await deliverRequestSyncDatabaseDifferences(delivery, { local: [], remote: inventories.remote },
    isAdoption ? orderAdoptionPulls(differences) : differences, signal, undefined, rejected) };
  const confirmed = await port.exchangeInventory();
  const transferred = round.delivered.length;
  const gaps = overwriteGaps(confirmed, round);
  const madeProgress = gaps.pending < differences.length;
  if (!gaps.releasable) return { complete: false, pending: gaps.pending, transferred, madeProgress };
  const finished = await host.write(db => db.transaction(async tx => {
    signal?.throwIfAborted();
    const local = await readFramedSyncOverwriteInventory(tx, context);
    const remaining = overwriteGaps({ local, remote: confirmed.remote }, round);
    if (!remaining.releasable) return null;
    if (remaining.pending && !await staysCurrentWithoutSyncGroupCoverage(tx, progress.groupId)) return null;
    await finishOverwrite(tx, progress, remaining.pending === 0);
    signal?.throwIfAborted();
    return { local, pending: remaining.pending };
  }));
  if (!finished) return { complete: false, pending: Math.max(gaps.pending, 1), transferred, madeProgress };
  if (isAdoption) requestSyncPerformance?.markAdoption('adoption_committed');
  if (!finished.pending) return { complete: true, pending: 0, transferred, madeProgress };
  await port.recordUnsynced?.(requestSyncRoundUnsynced(
    analyzeRequestSyncInventories({ local: finished.local, remote: confirmed.remote }), rejected));
  // Complete with `pending` left: receiving is over, and ordinary rounds keep trying for the rest.
  return { complete: true, pending: finished.pending, transferred, madeProgress, onlyRejectedObjectsPending: true as const };
}

/** Coverage claims the whole source library, so it only moves when nothing was left out. */
async function finishOverwrite(tx: DbPort, progress: SyncGroupOverwriteProgress, whole: boolean) {
  const adoption = await loadSyncGroupLocalAdoption(tx);
  const [begun] = await tx.query<{ updated_at: string }>('SELECT updated_at FROM sync_group_metadata WHERE key = ?',
    [adoption ? SYNC_GROUP_LOCAL_ADOPTION_KEY : SYNC_GROUP_OVERWRITE_PROGRESS_KEY]);
  await finishSyncGroupOverwriteProgress(tx, progress);
  if (adoption) {
    await finishSyncGroupLocalAdoption(tx, adoption);
    if (begun && whole) await coverAdoptedSyncGroupLibrary(tx, { groupId: adoption.groupId,
      providerDeviceId: adoption.providerDeviceId, startedAt: begun.updated_at });
    return;
  }
  const restore = await loadLatestSyncGroupRestoreEvent(tx, progress.groupId);
  if (!restore || restore.event.restore_id !== progress.overwriteId) throw new Error('framed_sync_restore_state_invalid');
  await markSyncGroupRestoreApplied(tx, restore.event);
  if (begun && whole) await coverRestoredSyncGroupLibrary(tx, { groupId: progress.groupId,
    providerDeviceId: progress.providerDeviceId, startedAt: begun.updated_at });
}
