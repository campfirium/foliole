import { deriveScopedVisibleNodeOrder, loadParentOrderSourcesWithDbPort, orderWorkspaceChildren, parentOrderId, type WorkspaceOrderMember } from '../../../../../lib/core/database/parentChildOrder';
import { workspaceMetadataOrderParents } from '../../../../../lib/core/database/workspaceContentProjection';
import type { WorkspaceSnapshot } from '../../../../../lib/core/database/workspaceSnapshot';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';

import { companionTopicSourceIds, companionWriteNodeOrder } from './companionWriteNodes';

/**
 * The visible order once a metadata write lands, derived before it is written: these writes keep every parent's
 * order sources, so only the parents they move nodes out of or into are ordered again. Sequential Reading must
 * plan from this order, as the desktop does, or a moved topic keeps its old place ahead of the source's topics.
 */
export async function deriveCompanionWriteNodeOrder(db: DbPort, snapshot: WorkspaceSnapshot,
  after: WorkspaceSnapshot['nodesById']) {
  const changed = Object.fromEntries(Object.entries(after).filter(([id, node]) => snapshot.nodesById[id] !== node));
  const parents = workspaceMetadataOrderParents(snapshot, after, changed);
  if (!parents.size) return snapshot.nodeOrder;
  return deriveScopedVisibleNodeOrder(Object.values(after).map(node => ({ id: node.id, parent_id: node.parentNodeId,
    title: node.title, created_at: node.createdAt, deleted_at: node.deletedAt ?? null })),
  snapshot.nodeOrder, parents, await loadParentOrderSourcesWithDbPort(db, [...parents]));
}

/**
 * The order a bounded move to Trash or restore plans from. A folder source reads only membership; a topic source also reads the
 * relative order of its visible subtree, so that subtree is listed first in the order the library gives it.
 */
export async function deriveCompanionTrashWriteOrder(db: DbPort, before: WorkspaceSnapshot['nodesById'],
  after: WorkspaceSnapshot['nodesById'], changedNodeIds: readonly string[]) {
  const members = companionWriteNodeOrder(after);
  const visible = new Set(members);
  const sources = [...new Set([...companionTopicSourceIds(before, changedNodeIds),
    ...companionTopicSourceIds(after, changedNodeIds)])].filter(id => visible.has(id));
  if (!sources.length) return members;
  const children = new Map<string, WorkspaceOrderMember[]>();
  for (const node of Object.values(after)) {
    if (node.parentNodeId === null) continue;
    const member = { id: node.id, parent_id: node.parentNodeId, title: node.title, created_at: node.createdAt,
      deleted_at: node.deletedAt ?? null };
    const siblings = children.get(node.parentNodeId);
    if (siblings) siblings.push(member);
    else children.set(node.parentNodeId, [member]);
  }
  // A source inside another source is already ordered by the outer walk.
  const outermost = sources.filter(id => {
    const seen = new Set([id]);
    for (let parent = after[id]?.parentNodeId; parent && !seen.has(parent); parent = after[parent]?.parentNodeId) {
      if (sources.includes(parent)) return false;
      seen.add(parent);
    }
    return true;
  });
  const parents: string[] = [];
  const pending = [...outermost];
  while (pending.length) {
    const id = pending.pop()!;
    parents.push(id);
    pending.push(...(children.get(id) ?? []).map(member => member.id));
  }
  const orderSources = await loadParentOrderSourcesWithDbPort(db, parents.map(parentOrderId));
  const ordered: string[] = [];
  const walk = (id: string) => {
    ordered.push(id);
    for (const child of orderWorkspaceChildren(orderSources.get(parentOrderId(id)), [...children.get(id) ?? []])) {
      if (!child.deleted_at) walk(child.id);
    }
  };
  for (const id of outermost) walk(id);
  return [...new Set([...ordered, ...members])];
}
