// The user actions the simulator knows, and which host performs them.
import { desktopActions } from './syncSimulatorDesktopOps.testSupport.js';
import { phoneActions } from './syncSimulatorPhoneOps.testSupport.js';
import type { ReadingProfile, SimDevice, SimNode, SimWorld } from './syncSimulatorWorld.testSupport.js';

/** The part of its parent's text a highlight or cloze was made from. */
export interface SimAnchorLink {
  id: string; kind: 'highlight' | 'cloze'; locator: { from: number; to: number; originalText: string };
}

export interface SimActions {
  create(input: { nodeId: string; parentNodeId: string; kind: string; title: string; content: string;
    reveal: string | null; at: string; anchorLink?: SimAnchorLink }): unknown;
  edit(node: SimNode, content: string, at: string): unknown;
  trash(nodeIds: string[], at: string): unknown;
  restore(nodeIds: string[], at: string): unknown;
  purge(nodeIds: string[]): unknown;
  move(node: SimNode, parentNodeId: string, at: string): unknown;
  saveReading(nodeId: string, reading: ReadingProfile | null, at: string, historyOrder?: boolean,
    completedReviewDay?: string): unknown;
  review(nodeId: string, opId: string, grade: 1 | 2 | 3 | 4, at: string): unknown;
}

export const actionsFor = (device: SimDevice) => device.desktop ? desktopActions(device) : phoneActions(device);

/** One kind of step; false when the device's library currently offers nothing to do it with. */
export type SimStep = (world: SimWorld, device: SimDevice, nodes: SimNode[]) => Promise<boolean>;

/** True when the user can open the node: it and every folder above it is out of Trash and leads to the top. */
function reachable(node: SimNode, byId: Map<string, SimNode>) {
  const visited = new Set<string>();
  for (let current: SimNode | undefined = node; current; current = byId.get(current.parent_id!)) {
    if (current.deleted_at || visited.has(current.id)) return false;
    visited.add(current.id);
    if (!current.parent_id) return true;
  }
  return false;
}

export function liveNodes(nodes: SimNode[]) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  return nodes.filter(node => node.id !== 'sim-root' && reachable(node, byId));
}

/** Folders the user can pick as a destination: the library's own top folder and every folder still reachable. */
export const openFolders = (nodes: SimNode[]) => nodes.filter(node => node.kind === 'folder'
  && (node.id === 'sim-root' ? !node.deleted_at : liveNodes(nodes).includes(node)));
