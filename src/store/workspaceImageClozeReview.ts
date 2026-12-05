import { createNewItemReviewProfiles } from './newItemReviewSlots';
import type { WorkspaceState } from './workspaceStore';

export function createImageClozeReviewProfile(state: WorkspaceState, parentNodeId: string, timestamp: string) {
  return createNewItemReviewProfiles({
    batchSize: 1,
    parentNodeId,
    state,
    now: timestamp
  })[0] ?? null;
}
