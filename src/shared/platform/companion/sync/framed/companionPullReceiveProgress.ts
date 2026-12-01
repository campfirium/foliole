import { compareFramedSyncDatabaseInventories } from '../../../../../../lib/core/sync/framedSyncDatabaseDifference.js';
import type { RequestSyncInventories } from '../../../../../../lib/core/sync/requestSyncDatabaseRound.js';
import type { CompanionDesktopSyncProgress } from '../../../companionDesktopSyncTypes.js';

import { createOverwriteReceiveProgress } from './companionOverwriteReceiveProgress.js';

export function createReceiveProgress(overwriteId: string | undefined,
  report: ((progress: CompanionDesktopSyncProgress) => void) | undefined, receivingOverwrite: () => boolean) {
  return overwriteId ? createOverwriteReceiveProgress(report, receivingOverwrite) : createPullReceiveProgress(report);
}

/**
 * Counts an ordinary pull as received objects against those still to pull. Each inventory exchange
 * revises the total, since the peer can gain changes while the round runs.
 */
function createPullReceiveProgress(report: ((progress: CompanionDesktopSyncProgress) => void) | undefined) {
  let total = 0;
  let received = 0;
  const emit = () => {
    if (total > 0) report?.({ phase: 'structure', completed: Math.min(total, received), total });
  };
  return {
    inventory(inventories: RequestSyncInventories) {
      if (!report) return inventories;
      const missing = compareFramedSyncDatabaseInventories(inventories)
        .filter(difference => difference.direction === 'remote_to_local').length;
      total = received + missing;
      emit();
      return inventories;
    },
    received(count: number) {
      if (count === received) return;
      received = count;
      emit();
    }
  };
}
