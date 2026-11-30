// Product defects the simulator has found and that are not fixed yet. Only the object a defect strands is let
// through; everything else must still converge. Delete the entry (and its scenario) together with the fix.
export interface ObjectFailure { nodeId: string; message: string; where: string }

/** Nodes whose difference is a known defect; none is known now. */
export function knownDefectNodes() {
  return new Set<string>();
}
