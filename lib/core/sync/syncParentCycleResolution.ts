// Two devices can each move a folder into the other. Whoever first holds both moves undoes the earlier one with a
// version built only from stored versions, so every device that does so builds the same one.
import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';
import { INBOX_NODE_ID } from '../database/specialNodeIds.js';

import type { DbPort } from './dbPort.js';
import { applySyncNodesWithDbPort } from './syncNodeApplyExecutor.js';
import { loadCurrentSyncNodeRecord, loadRetainedSyncNodeVersionFact } from './syncNodeGraph.js';
import { findNodeOnParentCycle } from './syncNodeParentChain.js';
import { buildResolutionRecord } from './syncNodeResolution.js';
import { laterNodeRecord } from './syncNodeSnapshotMerge.js';
import { ensureSyncSpecialRootNodes } from './syncSpecialRootNodes.js';

interface Placement {
  head: NativeSyncNodeRecord;
  /** The move that put the node where it is; absent when it never moved or its history no longer says. */
  move?: { version: NativeSyncNodeRecord; fromParentId: string | null };
}

/** Undoes moves until no parent chain from `nodeIds` loops; returns the nodes it moved. */
export async function breakNodeParentCycles(port: DbPort, nodeIds: readonly string[]) {
  const moved: string[] = [];
  let start = await findNodeOnParentCycle(port, nodeIds);
  while (start !== undefined) {
    const placements = await loadCyclePlacements(port, start);
    // A move not yet stored as a version cannot be compared; the cycle stays refused until it is published.
    if (!placements) break;
    const loser = earliestMove(placements);
    const nodeId = loser.head.object_id;
    await applyPlacement(port, loser.head, await resolveDestination(port, nodeId, loser));
    moved.push(nodeId);
    start = await findNodeOnParentCycle(port, nodeIds);
  }
  return moved;
}

async function parentOf(port: DbPort, nodeId: string) {
  const [node] = await port.query<{ parent_id: string | null }>('SELECT parent_id FROM nodes WHERE id = ?', [nodeId]);
  return node?.parent_id ?? null;
}

async function loadCyclePlacements(port: DbPort, start: string) {
  const path: string[] = [];
  let id: string | null = start;
  while (id !== null && !path.includes(id)) {
    path.push(id);
    id = await parentOf(port, id);
  }
  if (id === null) return null;
  const placements: Placement[] = [];
  for (const nodeId of path.slice(path.indexOf(id))) {
    const head = await loadCurrentSyncNodeRecord(port, nodeId);
    if (!head || head.snapshot.parent_id !== await parentOf(port, nodeId)) return null;
    placements.push(await loadPlacement(port, head));
  }
  return placements;
}

/** Follows the version line back past edits that kept the node in place, to the move that put it there. */
async function loadPlacement(port: DbPort, head: NativeSyncNodeRecord): Promise<Placement> {
  const seen = new Set<string>();
  let version = head;
  while (!seen.has(version.version_id!)) {
    seen.add(version.version_id!);
    const previous: NativeSyncNodeRecord[] = [];
    for (const versionId of [...version.parent_version_ids ?? []].sort()) {
      const fact = await loadRetainedSyncNodeVersionFact(port, versionId, false);
      if (fact) previous.push(fact);
    }
    const unmoved = previous.find(fact => fact.snapshot.parent_id === head.snapshot.parent_id);
    if (unmoved) {
      version = unmoved;
      continue;
    }
    return previous[0] ? { head, move: { version, fromParentId: previous[0].snapshot.parent_id } } : { head };
  }
  return { head };
}

/** The later move wins, as when one node is moved twice; without any known move the oldest head gives way. */
function earliestMove(placements: readonly Placement[]) {
  const movedHere = placements.filter(placement => placement.move);
  const candidates = movedHere.length ? movedHere : placements;
  const time = (placement: Placement) => placement.move?.version ?? placement.head;
  return candidates.reduce((earliest, next) =>
    laterNodeRecord(time(earliest), time(next)) === time(earliest) ? next : earliest);
}

/** Where the node was before the undone move, or Inbox when that place is gone or would loop again. */
async function resolveDestination(port: DbPort, nodeId: string, placement: Placement) {
  if (placement.move) {
    const { fromParentId } = placement.move;
    if (fromParentId === null || await canHold(port, fromParentId, nodeId)) return fromParentId;
  }
  await ensureSyncSpecialRootNodes(port, [{ nodeId: INBOX_NODE_ID, referencedAt: placement.head.updated_at }]);
  return INBOX_NODE_ID;
}

async function canHold(port: DbPort, folderId: string, nodeId: string) {
  const [folder] = await port.query('SELECT 1 FROM nodes WHERE id = ? AND deleted_at IS NULL', [folderId]);
  if (!folder) return false;
  const seen = new Set<string>();
  for (let id: string | null = folderId; id !== null && !seen.has(id); id = await parentOf(port, id)) {
    if (id === nodeId) return false;
    seen.add(id);
  }
  return true;
}

async function applyPlacement(port: DbPort, head: NativeSyncNodeRecord, parentId: string | null) {
  const resolution = buildResolutionRecord([head], head, head.body_text ?? head.snapshot.content ?? '',
    { ...head.snapshot, parent_id: parentId });
  const applied = await applySyncNodesWithDbPort(port,
    [{ ...resolution, ...(head.alternative_bodies ? { alternative_bodies: head.alternative_bodies } : {}) }],
    { enqueueSearchInvalidations: false, operation: 'local_mutation' });
  if (!applied.appliedIds.includes(head.object_id)) throw new Error(`sync_node_parent_cycle_unresolved:${head.object_id}`);
}
