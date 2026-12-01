import type { FramedSyncInventoryDifference } from '../../../../../../lib/core/sync/framedSyncInventory.js';

/** Permanent deletion records travel as nodes; diagnostics count them under their own key. */
export const PERMANENT_DELETION_COUNT_KEY = 'permanent_deletion';

/**
 * The objects a round delivered in each direction: distinct ids, plus per-type counts for diagnostics.
 * Types can share an id (a node and its child order), so type counts can add up to more than the ids.
 */
export function createSyncDeliveredObjects() {
  const received = new Set<string>();
  const sent = new Set<string>();
  const receivedTypes = createTypeCounter();
  const sentTypes = createTypeCounter();
  return {
    received,
    sent,
    add(difference: FramedSyncInventoryDifference, globalId: string) {
      const outgoing = difference.direction === 'local_to_remote';
      (outgoing ? sent : received).add(globalId);
      (outgoing ? sentTypes : receivedTypes).add(difference, globalId);
    },
    typeCounts: () => ({ receivedByType: receivedTypes.counts(), sentByType: sentTypes.counts() })
  };
}

function createTypeCounter() {
  const ids = new Map<string, Set<string>>();
  return {
    add(difference: FramedSyncInventoryDifference, globalId: string) {
      const type = difference.sourceSnapshot.permanentlyDeleted ? PERMANENT_DELETION_COUNT_KEY : difference.objectType;
      const seen = ids.get(type) ?? new Set<string>();
      ids.set(type, seen.add(globalId));
    },
    counts: (): Record<string, number> => Object.fromEntries([...ids].map(([type, seen]) => [type, seen.size]))
  };
}
