import { INBOX_NODE_ID } from '../../../../lib/core/database/specialNodeIds';
import type { NodeKind } from '../../../../lib/core/nodes/nodeKind';

import { canNodeBeMoved } from './nodeMovementRules';
import { prepareWorkspaceNodeChildrenIndex } from './workspaceNodeChildrenIndex';

/** Where restored content goes when a folder or topic above it is in Trash too. */
export type TrashRestorePlacement = 'path' | 'inbox';

interface RestoreNode {
  id: string;
  kind?: NodeKind;
  parentNodeId: string | null;
  deletedAt?: string | null | undefined;
  anchorLink?: unknown;
}
type RestoreNodes = Record<string, RestoreNode | undefined>;

/**
 * The selected nodes and what was deleted together with them, parents before children. Content below them that was
 * deleted separately has another deletion time and stays in Trash.
 */
export function collectTrashRestoreIds(nodes: RestoreNodes, selectedIds: readonly string[]) {
  const { children } = prepareWorkspaceNodeChildrenIndex(nodes);
  const selected = new Set(selectedIds);
  const restored = new Set<string>();
  const visited = new Map<string, string | null>();
  // A selected node inside another selected one is reached from above, which keeps parents first.
  const pending = selectedIds.filter(id => !hasAncestorIn(nodes, id, selected)).reverse()
    .map(id => ({ id, deletion: null as string | null }));
  while (pending.length) {
    const { id, deletion: inherited } = pending.pop()!;
    const node = nodes[id];
    if (!node || visited.has(id)) continue;
    const deletion = selected.has(id) && node.deletedAt ? node.deletedAt : inherited;
    visited.set(id, deletion);
    if (node.deletedAt && node.deletedAt === deletion) restored.add(id);
    // Below a separate deletion only an explicitly selected node can still be restored.
    const passed = node.deletedAt && node.deletedAt !== deletion ? null : deletion;
    for (const child of [...children.get(id) ?? []].reverse()) {
      if (child.key === child.id) pending.push({ id: child.id, deletion: passed });
    }
  }
  return [...restored];
}

/** Content below a node that is not restored after all would be lost from sight, so it stays in Trash with it. */
export function withoutSkippedBranches(nodes: RestoreNodes, restoredIds: readonly string[], skippedIds: readonly string[]) {
  const skipped = new Set(skippedIds);
  return restoredIds.filter(id => !skipped.has(id) && !hasAncestorIn(nodes, id, skipped));
}

/** The trashed ancestors each restored branch needs, and the top of every branch that needs any. */
export function findTrashRestorePath(nodes: RestoreNodes, restoredIds: readonly string[]) {
  const restored = new Set(restoredIds);
  const ancestorIds = new Set<string>();
  const branchIds: string[] = [];
  for (const id of restoredIds) {
    const missing: string[] = [];
    const seen = new Set([id]);
    let parentId = nodes[id]?.parentNodeId;
    while (parentId && !seen.has(parentId) && !restored.has(parentId)) {
      seen.add(parentId);
      if (nodes[parentId]?.deletedAt) missing.unshift(parentId);
      parentId = nodes[parentId]?.parentNodeId;
    }
    if (!missing.length) continue;
    branchIds.push(id);
    for (const ancestorId of missing) ancestorIds.add(ancestorId);
  }
  return { ancestorIds: [...ancestorIds], branchIds };
}

/** Whether the user has to choose a place: something above the selection is in Trash and all of it can live in Inbox. */
export function needsTrashRestoreChoice(nodes: RestoreNodes, selectedIds: readonly string[]) {
  const { branchIds } = findTrashRestorePath(nodes, collectTrashRestoreIds(nodes, selectedIds));
  return branchIds.length > 0 && branchIds.every(id => canRestoreToInbox(nodes[id]));
}

/** An excerpt or cloze stays with its source text, so it can only return along its path. */
function canRestoreToInbox(node: RestoreNode | undefined) {
  return Boolean(node?.kind) && canNodeBeMoved(node) && node!.id !== INBOX_NODE_ID;
}

/** The nodes to write: the restored ones, plus their trashed path or with their branches moved to Inbox. */
export function applyTrashRestorePlacement<T extends RestoreNode>(
  nodes: Record<string, T>, restoredIds: readonly string[], placement: TrashRestorePlacement
): T[] {
  const { ancestorIds, branchIds } = findTrashRestorePath(nodes, restoredIds);
  if (placement === 'path') return [...ancestorIds, ...restoredIds].map(id => ({ ...nodes[id]!, deletedAt: null }));
  if (!branchIds.every(id => canRestoreToInbox(nodes[id]))) throw new Error('trash_restore_inbox_unavailable');
  const moved = new Set(branchIds);
  return restoredIds.map(id => ({ ...nodes[id]!, deletedAt: null, ...(moved.has(id) ? { parentNodeId: INBOX_NODE_ID } : {}) }));
}

function hasAncestorIn(nodes: RestoreNodes, id: string, ids: ReadonlySet<string>) {
  const seen = new Set([id]);
  let parentId = nodes[id]?.parentNodeId;
  while (parentId && !seen.has(parentId)) {
    if (ids.has(parentId)) return true;
    seen.add(parentId);
    parentId = nodes[parentId]?.parentNodeId;
  }
  return false;
}
