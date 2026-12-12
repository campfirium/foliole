import type { createSyncPeerRoundOwnership } from '../../../../../../lib/core/sync/syncPeerRoundOwnership.js';
import type { CapacitorCompanionDatabaseOwner } from '../../runtime/capacitorCompanionDatabaseOwner.js';

type State = {
  rounds: ReturnType<typeof createSyncPeerRoundOwnership>;
  ready: Promise<void>;
  unsubscribe?: () => void;
};
export const peerRoundStates = new WeakMap<CapacitorCompanionDatabaseOwner, State>();

export function closeCompanionSyncPeerRounds(database: CapacitorCompanionDatabaseOwner) {
  const state = peerRoundStates.get(database);
  peerRoundStates.delete(database);
  state?.rounds.close(new Error('request_sync_foreground_ended'));
  state?.unsubscribe?.();
}
