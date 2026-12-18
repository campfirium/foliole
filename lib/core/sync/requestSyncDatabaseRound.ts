import type { FramedSyncInventoryDifference, FramedSyncInventoryEntry } from './framedSyncInventory.js';
import { createFramedSyncInventoryDependencyLookup } from './framedSyncInventoryDependencyLookup.js';
import { deliverFramedSyncDifferencesInDependencyOrder, readFramedSyncMissingDependency } from './framedSyncInventoryRoundDelivery.js';
import { REQUEST_SYNC_BATCH_OBJECTS, type RequestSyncObjectFailureStage, type RequestSyncObjectResult } from './requestSyncBatchContract.js';
import { hasConfirmedRequestSyncCommit } from './requestSyncCommittedProgress.js';
import { dailyFlowPriorityDifferences } from './requestSyncDailyFlowPriority.js';
import { HELD_BODY_UNAVAILABLE, rememberHeldBodyUnavailable, withoutUnavailableHeldBodies } from './requestSyncHeldBodies.js';
import { analyzeRequestSyncInventories, type RequestSyncInventoryAnalysis } from './requestSyncInventoryAnalysis.js';
import { isRequestSyncObjectFailure } from './requestSyncObjectFailure.js';
import { requestSyncDependencyRejection, requestSyncRejection, requestSyncRoundUnsynced, type RequestSyncRejections } from './requestSyncRoundUnsynced.js';
import type { SyncUnsyncedUpdate } from './syncUnsyncedItems.js';

export type RequestSyncInventories = {
  local: readonly FramedSyncInventoryEntry[];
  remote: readonly FramedSyncInventoryEntry[];
  inventoryDeferred?: number;
};

export interface RequestSyncDatabaseRoundPort {
  exchangeInventory(includeAdoptionParents?: boolean): Promise<RequestSyncInventories>;
  transferObjects(differences: readonly FramedSyncInventoryDifference[]): Promise<readonly RequestSyncObjectResult[]>;
  reportObjectError(difference: FramedSyncInventoryDifference, error: unknown, stage?: RequestSyncObjectFailureStage): void;
  /** Keeps the queryable record of what did not sync, once a round has compared both sides. */
  recordUnsynced?(update: SyncUnsyncedUpdate): Promise<unknown>;
  /** Starts watching for local changes; when one arrives, the pass stops pulling so it can go out first. */
  watchLocalChanges?(): () => boolean;
  /** Optional duration target for transfers that use the batch-boundary priority check. */
  pullTargetMs?: number;
}

export const REQUEST_SYNC_MAX_PASSES = 4;
/** First pull batch while local changes may be waiting; later batches use measured transfer time. */
export const REQUEST_SYNC_YIELDING_PULL_OBJECTS = 8;
/** Keep ordinary pulls short enough to yield promptly to new local edits. */
export const REQUEST_SYNC_YIELDING_PULL_TARGET_MS = 1500;

export async function runRequestSyncDatabaseRound(port: RequestSyncDatabaseRoundPort, signal?: AbortSignal) {
  // Watch from before each inventory read: an edit committed after the read is missing from it and must still yield.
  let localChanged = port.watchLocalChanges?.();
  let inventories = await port.exchangeInventory();
  let analysis = analyzeRequestSyncInventories(inventories);
  let transferred = 0;
  const initialPending = analysis.pending;
  let sourceChanged = Boolean(inventories.inventoryDeferred);
  let committed = false;
  const rejected: RequestSyncRejections = new Map();
  const result = async (pending: number) => {
    await port.recordUnsynced?.(requestSyncRoundUnsynced(analysis, rejected));
    return { complete: pending === 0, pending, transferred, madeProgress: pending < initialPending,
      ...pendingRoundState(analysis, pending, rejected, sourceChanged && committed && pending >= initialPending) };
  };
  let yielded = false;
  let prioritize = true;
  for (let pass = 0; pass < REQUEST_SYNC_MAX_PASSES; pass++) {
    signal?.throwIfAborted();
    const all = analysis.differences;
    const priority = prioritize ? dailyFlowPriorityDifferences(inventories, all) : [];
    const differences = priority.length ? priority : all;
    if (!differences.length && !inventories.inventoryDeferred) {
      return result(analysis.pending);
    }
    const round = await deliverRequestSyncDatabaseDifferences(port, inventories, differences, signal, localChanged, rejected);
    transferred += round.delivered.length;
    yielded = round.yielded;
    localChanged = port.watchLocalChanges?.();
    const next = await port.exchangeInventory();
    const nextAnalysis = analyzeRequestSyncInventories(next, inventories);
    sourceChanged ||= round.sourceChanged || Boolean(next.inventoryDeferred);
    committed ||= hasConfirmedRequestSyncCommit(inventories, next, round.delivered);
    if (onlyRejectedObjectsPending(nextAnalysis, nextAnalysis.pending, rejected)) {
      analysis = nextAnalysis;
      return result(nextAnalysis.pending);
    }
    // A body the peer could not restore is sent in full next pass, although the inventories have not moved.
    if (nextAnalysis.stateUnchanged && !round.resendBodies &&
        !next.inventoryDeferred && !inventories.inventoryDeferred) {
      if (priority.length && priority.length < all.length) {
        prioritize = false;
        inventories = next;
        analysis = nextAnalysis;
        continue;
      }
      const pending = Math.max(nextAnalysis.pending, round.deferred.length);
      return result(pending);
    }
    prioritize = true;
    inventories = next;
    analysis = nextAnalysis;
  }
  const sent = yielded ? await sendLocalChanges(port, inventories, analysis, rejected, signal) : null;
  if (sent) {
    transferred += sent.delivered.length;
    return result(Math.max(analysis.pending - sent.delivered.length, sent.deferred.length));
  }
  return result(analysis.pending);
}

function onlyRejectedObjectsPending(analysis: RequestSyncInventoryAnalysis, pending: number, rejected: RequestSyncRejections) {
  return pending > 0 && analysis.differences.length === pending &&
    analysis.differences.every(difference => rejected.has(key(difference)));
}

function pendingRoundState(analysis: RequestSyncInventoryAnalysis, pending: number, rejected: RequestSyncRejections, dynamic: boolean) {
  if (onlyRejectedObjectsPending(analysis, pending, rejected)) return { onlyRejectedObjectsPending: true as const };
  return pending > 0 && dynamic ? { dynamicBacklog: true as const } : {};
}

/** The last pass stopped pulling for a local edit; send it now rather than in the next scheduled round. */
async function sendLocalChanges(port: RequestSyncDatabaseRoundPort, inventories: RequestSyncInventories,
  analysis: RequestSyncInventoryAnalysis, rejected: RequestSyncRejections, signal?: AbortSignal) {
  const outgoing = analysis.differences
    .filter(difference => difference.direction === 'local_to_remote');
  return outgoing.length ? deliverRequestSyncDatabaseDifferences(port, inventories, outgoing, signal, () => false, rejected) : null;
}

export async function deliverRequestSyncDatabaseDifferences(port: RequestSyncDatabaseRoundPort,
  inventories: RequestSyncInventories, differences: readonly FramedSyncInventoryDifference[], signal?: AbortSignal,
  localChanged = port.watchLocalChanges?.(), rejected: RequestSyncRejections = new Map()) {
  differences = differences.map(withoutUnavailableHeldBodies);
  const outcomes = new Map<string, RequestSyncObjectResult>();
  const attempted: FramedSyncInventoryDifference[] = [];
  const sizer = pullBatchSizer(Boolean(localChanged), port.pullTargetMs);
  let yielded = false;
  const eligible = differences.filter(difference => !rejected.has(key(difference)));
  for (const batch of directionBatches(eligible, sizer.next)) {
    signal?.throwIfAborted();
    const pull = batch[0]!.direction === 'remote_to_local';
    if (pull && localChanged?.()) { yielded = true; break; }
    const startedAt = Date.now();
    const results = await port.transferObjects(batch);
    if (results.length !== batch.length) throw new Error('request_sync_batch_results_missing');
    if (pull) sizer.measured(batch.length, Date.now() - startedAt);
    for (const [index, difference] of batch.entries()) outcomes.set(key(difference), results[index]!);
    attempted.push(...batch);
  }
  const delivered: FramedSyncInventoryDifference[] = [];
  const completed = new Set<string>();
  let sourceChanged = false;
  let resendBodies = false;
  const deferred = await deliverFramedSyncDifferencesInDependencyOrder(attempted, async difference => {
    signal?.throwIfAborted();
    if (rejected.has(key(difference))) return 'deferred';
    try {
      const cached = outcomes.get(key(difference));
      outcomes.delete(key(difference));
      const dependency = cached?.error ? readFramedSyncMissingDependency(cached.error) : null;
      const stale = dependency && completed.has(key({ ...difference, ...dependency }));
      const result = cached && !stale ? cached : (await port.transferObjects([difference]))[0];
      assertRoundObjectResult(result, difference);
      if (result.error && isRequestSyncObjectFailure(result.error)) {
        rejected.set(key(difference), requestSyncRejection(difference, result.error, result.failureStage));
        port.reportObjectError(difference, new Error(result.error), result.failureStage);
        return 'deferred';
      }
      if (result.error) throw new Error(result.error);
      delivered.push(difference);
      completed.add(key(difference));
      return 'delivered';
    } catch (error) {
      signal?.throwIfAborted();
      const detail = (error instanceof Error ? error.message : String(error)).replace(/^framed_sync_http_400:/u, '');
      if (detail === HELD_BODY_UNAVAILABLE) {
        rememberHeldBodyUnavailable(difference.globalId);
        resendBodies = true;
      }
      const changed = detail === HELD_BODY_UNAVAILABLE || detail === 'framed_sync_source_changed' ||
        detail === 'framed_sync_difference_request_source_changed';
      if (!changed) throw error;
      sourceChanged ||= changed;
      return 'deferred';
    }
  }, createFramedSyncInventoryDependencyLookup(inventories), propagateRejection(rejected));
  return { delivered, deferred, sourceChanged, resendBodies, yielded };
}

function propagateRejection(rejected: RequestSyncRejections) {
  return (difference: FramedSyncInventoryDifference, parent: FramedSyncInventoryDifference) => {
    if (rejected.has(key(parent)) && !rejected.has(key(difference))) rejected.set(key(difference), requestSyncDependencyRejection(difference));
  };
}

function assertRoundObjectResult(result: RequestSyncObjectResult | undefined, difference: FramedSyncInventoryDifference):
  asserts result is RequestSyncObjectResult {
  if (!result || result.globalId !== difference.globalId || result.objectType !== difference.objectType) {
    throw new Error('request_sync_batch_identity_mismatch');
  }
}

/** Local changes go out first, so an edit never waits behind applying what the peer sent. */
function* directionBatches(differences: readonly FramedSyncInventoryDifference[], pullObjects: () => number) {
  for (const direction of ['local_to_remote', 'remote_to_local'] as const) {
    const items = differences.filter(difference => difference.direction === direction);
    for (let offset = 0; offset < items.length;) {
      const size = direction === 'remote_to_local' ? pullObjects() : REQUEST_SYNC_BATCH_OBJECTS;
      yield items.slice(offset, offset + size);
      offset += size;
    }
  }
}

/** Where a local change may be waiting, keep each pull batch near the target time on this device. */
function pullBatchSizer(yielding: boolean, targetMs = REQUEST_SYNC_YIELDING_PULL_TARGET_MS) {
  let size = yielding ? REQUEST_SYNC_YIELDING_PULL_OBJECTS : REQUEST_SYNC_BATCH_OBJECTS;
  return {
    next: () => size,
    measured(objects: number, elapsedMs: number) {
      if (!yielding) return;
      const perObject = Math.max(elapsedMs, 1) / objects;
      size = Math.min(REQUEST_SYNC_BATCH_OBJECTS, Math.max(1, Math.floor(targetMs / perObject)));
    }
  };
}

function key(difference: FramedSyncInventoryDifference) {
  return `${difference.direction}\0${difference.objectType}\0${difference.globalId}`;
}
