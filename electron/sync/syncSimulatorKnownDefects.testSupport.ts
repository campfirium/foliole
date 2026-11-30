// Product defects the simulator has found and that are not fixed yet. Only the object a defect strands is let
// through; everything else must still converge. Delete the entry (and its scenario) together with the fix.
import { simNodes, type SimWorld } from './syncSimulatorWorld.testSupport.js';

export interface ObjectFailure { nodeId: string; message: string; where: string }

/** True when following the parents any device holds leads back to the node: devices moved folders into each other. */
function inParentCycle(world: SimWorld, nodeId: string) {
  const parents = new Map<string, Set<string>>();
  for (const device of world.devices) {
    for (const node of simNodes(device)) {
      if (node.parent_id) parents.set(node.id, (parents.get(node.id) ?? new Set()).add(node.parent_id));
    }
  }
  const pending = [...parents.get(nodeId) ?? []];
  const visited = new Set<string>();
  while (pending.length) {
    const next = pending.pop()!;
    if (next === nodeId) return true;
    if (visited.has(next)) continue;
    visited.add(next);
    pending.push(...parents.get(next) ?? []);
  }
  return false;
}

/** Nodes whose difference is the known defect. */
export function knownDefectNodes(world: SimWorld, failures: readonly ObjectFailure[]) {
  return new Set(failures.filter(failure => failure.message === 'framed_sync_node_parent_cycle'
    && inParentCycle(world, failure.nodeId)).map(failure => failure.nodeId));
}
