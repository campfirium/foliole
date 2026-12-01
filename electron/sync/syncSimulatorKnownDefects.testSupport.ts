// Product defects the simulator has found and that are not fixed yet. Only the object a defect strands is let
// through; everything else must still converge. Delete the entry (and its scenario) together with the fix.
export interface ObjectFailure { nodeId: string; message: string; where: string }

/** Nodes whose difference is a known defect; none is known now. */
export function knownDefectNodes() {
  return new Set<string>();
}

/**
 * A device recomputes a card with the retention it holds then, and keeps the result when the setting changes later.
 * Once retention changed, due dates and the state they imply (an interval under a day stays learning) may differ;
 * the review counts must still match. A setting arriving in the same batch as the reviews is read too late as well.
 */
export const knownDefectReviewColumns = (world: { retentionChanged: boolean }) =>
  new Set(world.retentionChanged ? ['due', 'state'] : []);
