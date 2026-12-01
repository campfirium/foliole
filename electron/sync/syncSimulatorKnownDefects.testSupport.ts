// Product defects the simulator has found and that are not fixed yet. Only the object a defect strands is let
// through; everything else must still converge. Delete the entry (and its scenario) together with the fix.
import type { SimDevice, SimWorld } from './syncSimulatorWorld.testSupport.js';

export interface ObjectFailure { nodeId: string; message: string; where: string }

/** Nodes a known defect leaves differing, each with the phones that are stuck on it. */
export type StrandedNodes = ReadonlyMap<string, ReadonlySet<string>>;

/** One check per open defect: whether the phone refuses the member's version of the node because of it. */
const OPEN: ReadonlyArray<(phone: SimDevice, member: SimDevice, nodeId: string) => boolean> = [];

/**
 * Which phones a known defect leaves behind, or null when anything stuck is not that defect: every difference and
 * refusal of a node must be between such a phone and a member it refuses.
 */
export function knownDefectNodes(world: SimWorld,
  stuck: readonly { nodeId: string; where: string; message?: string }[]): StrandedNodes | null {
  const stranded = new Map<string, Set<string>>();
  for (const { nodeId, where, message } of stuck) {
    const [pair, type] = where.split(' ') as [string, string];
    const [left, right] = pair.split('<>').map(id => world.members.find(device => device.id === id));
    const phone = left && !left.desktop ? left : right && !right.desktop ? right : undefined;
    const other = phone === left ? right : left;
    if (!phone || !other || type !== 'node' || (message && message !== `sync_node_apply_blocked:${nodeId}`)
      || !OPEN.some(refuses => refuses(phone, other, nodeId))) return null;
    stranded.set(nodeId, new Set([...stranded.get(nodeId) ?? [], phone.id]));
  }
  for (const [nodeId, phones] of stranded) {
    for (const phone of phones) world.trace.push(`known defect: ${phone} refuses ${nodeId}`);
  }
  return stranded;
}
