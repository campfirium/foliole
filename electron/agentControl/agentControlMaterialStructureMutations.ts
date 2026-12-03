import { randomUUID } from 'node:crypto';

import type { DatabaseRow } from '../../lib/core/database/driver.js';
import type { NodeReadingPayload } from '../../lib/core/database/nodeReadingPayload.js';
import { loadDerivedNodeOrder } from '../../lib/core/database/parentChildOrder.js';
import {
  HOME_NODE_ID,
  INBOX_NODE_ID,
  TRASH_NODE_ID,
  VIRTUAL_ROOT_NODE_ID
} from '../../lib/core/database/specialNodeIds.js';
import { deriveNodeTitleFromContent } from '../../lib/core/nodes/deriveNodeTitle.js';
import { moveOrderChildren } from '../../lib/core/nodes/structureMoveOrder.js';
import {
  allocateNewItemReviewDueDates,
  createInitialNewItemReviewProfile
} from '../../lib/core/review/newItemReviewSlots.js';
import { openDatabaseConnection } from '../database/connection.js';
import { moveNodes, replaceNodeOrder, restoreNodes, upsertNodeSnapshot } from '../database/nodeMutations.js';
import { loadReviewSchedulerSettings } from '../reviewSchedulerSettings.js';

import { persistAgentControlReviewHistory, type AgentControlItemReviewSchedule } from './agentControlLearningImport.js';
import { createMaterialWithReceipt } from './agentControlMaterialCreateReceipts.js';
import { AgentMaterialMutationError } from './agentControlMaterialMutations.js';
import { readAgentControlMaterial } from './agentControlMaterials.js';

interface NodeRow extends DatabaseRow {
  deleted_at: string | null;
  id: string;
  kind: string;
  parent_id: string | null;
  updated_at: string;
}

type CreateMaterialInput =
  | { content?: string; kind: 'folder' | 'topic'; parentId: string | null; reading?: NodeReadingPayload; title: string }
  | { content: string; kind: 'item'; parentId: string | null; reveal: string; reviewSchedule?: AgentControlItemReviewSchedule };

export function createAgentControlMaterial(input: CreateMaterialInput, requestId?: string) {
  if (requestId) {
    const fingerprintInput = {
      ...input,
      content: input.content ?? '',
      parentId: resolveParentId(input.kind, input.parentId)
    };
    return createMaterialWithReceipt(requestId, fingerprintInput, () => insertAgentControlMaterial(input));
  }
  if (input.kind === 'item' ? input.reviewSchedule : input.kind === 'topic' && input.reading) {
    return { material: openDatabaseConnection().driver.transaction(() => insertAgentControlMaterial(input)), replayed: false };
  }
  return { material: insertAgentControlMaterial(input), replayed: false };
}

function insertAgentControlMaterial(input: CreateMaterialInput) {
  const nodes = readNodes();
  const parentId = resolveParentId(input.kind, input.parentId);
  ensureParent(nodes, parentId, input.kind);
  const now = new Date().toISOString();
  const id = randomUUID();
  const itemSchedule = input.kind === 'item' ? input.reviewSchedule : undefined;
  const review = input.kind === 'item' ? createItemReview(nodes, now, itemSchedule?.due) : null;
  upsertNodeSnapshot({
    anchorLink: null, content: input.content ?? '', createdAt: now, isTitleManual: input.kind !== 'item',
    kind: input.kind, nodeId: id, parentNodeId: parentId, position: null,
    reveal: input.kind === 'item' ? input.reveal : null,
    ...(review ? { review } : {}),
    ...(itemSchedule ? { priority: itemSchedule.priority } : {}),
    ...(input.kind === 'topic' && input.reading ? { priority: input.reading.priority, reading: input.reading } : {}),
    title: input.kind === 'item' ? deriveNodeTitleFromContent(input.content) : input.title,
    updatedAt: now
  });
  if (itemSchedule?.history) persistAgentControlReviewHistory(id, itemSchedule.history);
  return readMaterialOrThrow(id);
}

export function moveAgentControlMaterial(input: { expectedUpdatedAt: string; id: string; parentId: string | null }) {
  const nodes = readNodes();
  const node = requireActiveNode(nodes, input.id);
  if (node.updated_at !== input.expectedUpdatedAt) throw new AgentMaterialMutationError('conflict', 409);
  const parentId = resolveParentId(node.kind, input.parentId);
  ensureParent(nodes, parentId, node.kind);
  const subtree = descendantsOf(nodes, input.id);
  if (parentId && subtree.has(parentId)) throw new AgentMaterialMutationError('invalid_request', 400);
  const order = readActiveOrder();
  const movedIds = order.filter((id) => subtree.has(id));
  if (!movedIds.includes(node.id)) throw new AgentMaterialMutationError('not_found', 404);
  const remaining = order.filter((id) => !subtree.has(id));
  const nextOrder = insertAtParentEnd(remaining, nodes, movedIds, parentId);
  moveNodes({
    parentOrders: [...new Set([node.parent_id, parentId])].map((parentNodeId) => ({ parentNodeId,
      expectedChildIds: moveOrderChildren(parentNodeId, order.filter((id) =>
        nodes.find((member) => member.id === id)?.parent_id === parentNodeId)),
      childIds: moveOrderChildren(parentNodeId, nextOrder.filter((id) =>
        (id === node.id ? parentId : nodes.find((member) => member.id === id)?.parent_id) === parentNodeId)) })),
    maintainSequentialReading: node.parent_id !== parentId,
    defaultPriority: loadReviewSchedulerSettings().pushQueue.defaultPriority,
    nodes: [{ nodeId: node.id, expectedParentNodeId: node.parent_id, parentNodeId: parentId, updatedAt: new Date().toISOString() }]
  });
  return readMaterialOrThrow(node.id);
}

export function reorderAgentControlMaterials(input: { materialIds: string[]; parentId: string | null }) {
  const nodes = readNodes();
  ensureParent(nodes, input.parentId, 'topic');
  const siblings = nodes.filter((node) => !node.deleted_at && node.parent_id === input.parentId).map((node) => node.id);
  if (!sameIds(siblings, input.materialIds)) throw new AgentMaterialMutationError('conflict', 409);
  const order = readActiveOrder();
  const siblingTree = new Set(siblings.flatMap((id) => [...descendantsOf(nodes, id)]));
  const insertionIndex = order.findIndex((id) => siblingTree.has(id));
  if (insertionIndex < 0 && siblings.length > 0) throw new AgentMaterialMutationError('conflict', 409);
  const ordered = input.materialIds.flatMap((id) => order.filter((item) => descendantsOf(nodes, id).has(item)));
  const remaining = order.filter((id) => !siblingTree.has(id));
  remaining.splice(insertionIndex < 0 ? remaining.length : insertionIndex, 0, ...ordered);
  replaceNodeOrder(remaining);
  return { material_ids: input.materialIds, parent_id: input.parentId, reordered_count: input.materialIds.length };
}

export function restoreAgentControlMaterial(id: string, expectedUpdatedAt: string) {
  const nodes = readNodes();
  const node = nodes.find((item) => item.id === id);
  if (!node) throw new AgentMaterialMutationError('not_found', 404);
  if (node.updated_at !== expectedUpdatedAt) throw new AgentMaterialMutationError('conflict', 409);
  if (!node.deleted_at) return { already_restored: true, material: readMaterialOrThrow(id), restored_ids: [] };
  const result = restoreNodes({ nodeIds: collectRestoreIds(nodes, node) });
  return {
    already_restored: false,
    material: readMaterialOrThrow(id),
    restored_ids: result.restoredNodeIds,
    skipped_conflicts: result.skippedConflicts
  };
}

/** Deleted ancestors, the material, and what was deleted together with it; separate deletions stay in Trash. */
function collectRestoreIds(nodes: NodeRow[], node: NodeRow) {
  const together = nodes.filter((item) => !item.deleted_at || item.deleted_at === node.deleted_at);
  const byId = new Map(nodes.map((item) => [item.id, item]));
  const ids = [...descendantsOf(together, node.id)].filter((id) => byId.get(id)?.deleted_at);
  const seen = new Set([node.id]);
  for (let parent = byId.get(node.parent_id ?? ''); parent && !seen.has(parent.id); parent = byId.get(parent.parent_id ?? '')) {
    seen.add(parent.id);
    if (parent.deleted_at) ids.unshift(parent.id);
  }
  return ids;
}

function readNodes() {
  return openDatabaseConnection().driver.queryAll<NodeRow>('SELECT id, parent_id, kind, deleted_at, updated_at FROM nodes');
}

function readActiveOrder() {
  const driver = openDatabaseConnection().driver;
  const active = new Set(driver.queryAll<{ id: string }>('SELECT id FROM nodes WHERE deleted_at IS NULL').map((row) => row.id));
  return loadDerivedNodeOrder(driver).filter((id) => active.has(id));
}

function requireActiveNode(nodes: NodeRow[], id: string) {
  const node = nodes.find((item) => item.id === id && !item.deleted_at);
  if (!node) throw new AgentMaterialMutationError('not_found', 404);
  return node;
}

function ensureParent(nodes: NodeRow[], parentId: string | null, childKind: string) {
  if (!parentId) return;
  if (childKind === 'item') {
    const parent = nodes.find((node) => node.id === parentId && !node.deleted_at);
    if (!parent || isForbiddenItemParentId(parentId) || !isAllowedItemParent(parent)) {
      throw new AgentMaterialMutationError('invalid_request', 400);
    }
    return;
  }
  const parent = requireActiveNode(nodes, parentId);
  if (parent.kind === 'folder') return;
  throw new AgentMaterialMutationError('invalid_request', 400);
}

function isForbiddenItemParentId(parentId: string) {
  return parentId === HOME_NODE_ID || parentId === TRASH_NODE_ID || parentId === VIRTUAL_ROOT_NODE_ID;
}

function isAllowedItemParent(parent: NodeRow) {
  if (parent.id === INBOX_NODE_ID) return true;
  if (parent.parent_id === VIRTUAL_ROOT_NODE_ID) return false;
  return parent.kind === 'folder' || parent.kind === 'topic';
}

function resolveParentId(kind: string, parentId: string | null) {
  return kind === 'item' && parentId === null ? INBOX_NODE_ID : parentId;
}

function createItemReview(nodes: NodeRow[], now: string, importedDue?: string) {
  const due = importedDue ?? allocateNewItemReviewDueDates({
    batchSize: 1,
    newDayStartsAtHour: loadReviewSchedulerSettings().newDayStartsAtHour,
    newItemLoadBalancingDays: loadReviewSchedulerSettings().newItemLoadBalancingDays,
    nodes: readItemReviewLoad(nodes),
    now
  })[0];
  if (!due) {
    throw new AgentMaterialMutationError('invalid_request', 400);
  }
  return createInitialNewItemReviewProfile(due);
}

function readItemReviewLoad(nodes: NodeRow[]) {
  const dueById = new Map(openDatabaseConnection().driver.queryAll<{ due: string; node_id: string }>(
    'SELECT node_id, due FROM node_review'
  ).map((row) => [row.node_id, row.due]));
  return nodes.map((node) => ({
    kind: node.kind,
    review: dueById.has(node.id) ? { due: dueById.get(node.id)! } : null
  }));
}

function descendantsOf(nodes: NodeRow[], rootId: string) {
  const result = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (!result.has(node.id) && node.parent_id && result.has(node.parent_id)) {
        result.add(node.id);
        changed = true;
      }
    }
  }
  return result;
}

function insertAtParentEnd(order: string[], nodes: NodeRow[], inserted: string[], parentId: string | null) {
  if (!parentId) return [...order, ...inserted];
  const parentTree = descendantsOf(nodes, parentId);
  let index = order.length;
  for (let cursor = 0; cursor < order.length; cursor += 1) {
    const candidate = order[cursor];
    if (candidate && parentTree.has(candidate)) index = cursor + 1;
  }
  return [...order.slice(0, index), ...inserted, ...order.slice(index)];
}

function sameIds(left: string[], right: string[]) {
  return left.length === right.length && new Set(left).size === left.length && left.every((id) => right.includes(id));
}

function readMaterialOrThrow(id: string) {
  const material = readAgentControlMaterial(id);
  if (!material) throw new AgentMaterialMutationError('not_found', 404);
  return material;
}
