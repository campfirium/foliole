import { iterateFramedSyncDatabaseDifferences } from './framedSyncDatabaseDifference.js';
import { sameFramedSyncInventoryEntry } from './framedSyncInventoryEntryEquality.js';
import type { RequestSyncInventories } from './requestSyncDatabaseRound.js';
import { syncUnsyncedIdentity } from './syncUnsyncedItems.js';

/** Collect all decisions while validating and comparing this inventory, without another full scan. */
export function analyzeRequestSyncInventories(current: RequestSyncInventories, previous?: RequestSyncInventories) {
  const unready = new Map<string, { objectType: string; globalId: string; side: 'local' | 'remote' }>();
  let stateUnchanged = Boolean(previous && current.local.length === previous.local.length &&
    current.remote.length === previous.remote.length);
  const differences = Array.from(iterateFramedSyncDatabaseDifferences(current, (entry, side, index) => {
    if (entry.unready) unready.set(syncUnsyncedIdentity(entry), { objectType: entry.objectType, globalId: entry.globalId, side });
    const before = previous?.[side][index];
    if (stateUnchanged && (!before || !sameFramedSyncInventoryEntry(entry, before))) stateUnchanged = false;
  }));
  // A difference already counts work for that identity. Equal missing bodies have no direction to transfer.
  const unreadyWithoutDifference = new Set(unready.keys());
  for (const difference of differences) {
    if (!unreadyWithoutDifference.size) break;
    unreadyWithoutDifference.delete(syncUnsyncedIdentity(difference));
  }
  return { differences, stateUnchanged, unready,
    pending: (current.inventoryDeferred ?? 0) + differences.length + unreadyWithoutDifference.size };
}

export type RequestSyncInventoryAnalysis = ReturnType<typeof analyzeRequestSyncInventories>;
