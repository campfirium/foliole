import { nodeReadingSummary } from '../../../../lib/core/nodes/nodeLearningSummary';
import type { FolderListSchedule } from '../../../../lib/platform/folderListViewContract';
import type { FolderListField } from '../../../../lib/platform/folderListViewLook';

import { readFolderListLocation } from './folderListMemberships';
import type { FolderListSortKey } from './folderListOrdering';
import { projectMarkdownDisplayText } from './nodeListLabelProjection';
import type { Node } from './nodeTypes';
import {
  WORKSPACE_LIST_OPENING_FALLBACK,
  getWorkspaceListNodeAuthor,
  getWorkspaceListNodeOpening,
  hasShelvedWorkspaceListTopicAncestor
} from './workspaceListNode';

export type FolderListTextField = Exclude<FolderListField, 'image'>;
export type FolderListFieldKind = 'date' | 'enum' | 'number' | 'text';
export type FolderListFieldValue = number | string | null;
export const FOLDER_LIST_READING_STATES = ['unhandled', 'active', 'locked', 'shelved', 'dismissed'] as const;
export type FolderListReadingState = (typeof FOLDER_LIST_READING_STATES)[number];

const FIELD_KINDS: Record<FolderListTextField, FolderListFieldKind> = {
  author: 'text', dateImported: 'date', dateLastOpened: 'date', dateSaved: 'date', dives: 'text', excerpts: 'number',
  items: 'number', lastHandled: 'date', location: 'text', nextAt: 'date', opening: 'text', priority: 'enum',
  reads: 'number', state: 'enum', title: 'text', virtuals: 'text'
};

export function folderListFieldKind(field: FolderListTextField) {
  return FIELD_KINDS[field];
}

export function folderListSortKeyOfField(field: FolderListTextField): FolderListSortKey {
  return field === 'title' ? 'name' : field;
}

/** The field a list is sorted by; null for orders that are not a field. */
export function folderListFieldOfSortKey(key: FolderListSortKey): FolderListTextField | null {
  if (key === 'manual' || key === 'dateDeleted') return null;
  return key === 'name' ? 'title' : key;
}

/** Values that are not stored on the node itself. Parts nobody asked for stay empty. */
export interface FolderListFieldData {
  dives?: ReadonlyMap<string, string>;
  excerpts: ReadonlyMap<string, number>;
  items: ReadonlyMap<string, number>;
  nodeOpenStateById: Record<string, { lastOpenedAt?: string | null } | undefined>;
  nodesById: Record<string, Node | undefined>;
  priorities: ReadonlyMap<string, number>;
  schedule: FolderListSchedule;
  virtuals?: ReadonlyMap<string, string>;
}

function timestamp(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed && !Number.isNaN(new Date(trimmed).getTime()) ? trimmed : null;
}

export function readFolderListNodeTitle(node: Node) {
  return projectMarkdownDisplayText(node.title) || node.title;
}

function readState(node: Node, nodesById: FolderListFieldData['nodesById']): FolderListReadingState | null {
  if (node.kind !== 'topic') return null;
  if (hasShelvedWorkspaceListTopicAncestor(node, nodesById)) return 'shelved';
  const reading = nodeReadingSummary(node);
  if (!reading || (reading.state === 'active' && reading.repetitionCount === 0)) return 'unhandled';
  // Imported topics that SuperMemo had finished have no matching state here.
  return reading.state === 'done' ? null : reading.state;
}

function readNextAt(node: Node, data: FolderListFieldData) {
  // A stored plan only counts while the topic is in rotation.
  return nodeReadingSummary(node)?.state === 'active' && readState(node, data.nodesById) !== 'shelved'
    ? timestamp(data.schedule[node.id]?.nextAt)
    : null;
}

export function readFolderListFieldValue(
  node: Node, field: FolderListTextField, data: FolderListFieldData
): FolderListFieldValue {
  switch (field) {
    case 'title': return readFolderListNodeTitle(node);
    case 'author': return getWorkspaceListNodeAuthor(node);
    case 'location': return readFolderListLocation(node, data.nodesById);
    case 'virtuals': return data.virtuals?.get(node.id) ?? null;
    case 'dives': return data.dives?.get(node.id) ?? null;
    case 'opening': {
      const opening = getWorkspaceListNodeOpening(node);
      return opening === WORKSPACE_LIST_OPENING_FALLBACK ? null : projectMarkdownDisplayText(opening) || null;
    }
    case 'dateSaved': return timestamp(node.updatedAt);
    case 'dateImported': return timestamp(node.createdAt) ?? timestamp(node.updatedAt);
    case 'dateLastOpened': return timestamp(data.nodeOpenStateById[node.id]?.lastOpenedAt);
    case 'state': return readState(node, data.nodesById);
    case 'excerpts': return data.excerpts.get(node.id) ?? 0;
    case 'items': return data.items.get(node.id) ?? 0;
    case 'reads': return nodeReadingSummary(node)?.repetitionCount ?? 0;
    case 'lastHandled': return timestamp(data.schedule[node.id]?.lastHandledAt);
    case 'nextAt': return readNextAt(node, data);
    case 'priority': return data.priorities.get(node.id) ?? null;
  }
}

/** Text a person reads or filters by, before wording such as state names is translated. */
export function folderListFieldDay(value: FolderListFieldValue) {
  return typeof value === 'string' ? new Date(value).toISOString().slice(0, 10) : '';
}

type MaterialNode = Pick<Node, 'id' | 'kind' | 'parentNodeId'> & { anchorLink?: { kind: string } | null };

/** Counts excerpts and Items anywhere below each listed node. */
export function countFolderListMaterial(
  listed: readonly { id: string }[], nodesById: Record<string, MaterialNode | undefined>, trashedNodeIds: readonly string[]
) {
  const wanted = new Set(listed.map((node) => node.id));
  const trashed = new Set(trashedNodeIds);
  const excerpts = new Map<string, number>();
  const items = new Map<string, number>();
  for (const node of Object.values(nodesById)) {
    if (!node) continue;
    const isExcerpt = node.kind === 'topic'
      && (node.anchorLink?.kind === 'highlight' || node.anchorLink?.kind === 'image-excerpt');
    if (!isExcerpt && node.kind !== 'item') continue;
    const counts = isExcerpt ? excerpts : items;
    for (const id of listedAncestors(node, nodesById, wanted, trashed)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return { excerpts, items };
}

function listedAncestors(
  node: MaterialNode, nodesById: Record<string, MaterialNode | undefined>, wanted: ReadonlySet<string>, trashed: ReadonlySet<string>
) {
  const found: string[] = [];
  const visited = new Set<string>();
  if (trashed.has(node.id)) return found;
  let parentId = node.parentNodeId;
  while (parentId && !visited.has(parentId)) {
    if (trashed.has(parentId)) return [];
    if (wanted.has(parentId)) found.push(parentId);
    visited.add(parentId);
    parentId = nodesById[parentId]?.parentNodeId ?? null;
  }
  return found;
}

const STATE_ORDER = new Map<FolderListFieldValue, number>(FOLDER_LIST_READING_STATES.map((state, index) => [state, index]));

function compareValues(field: FolderListTextField, left: FolderListFieldValue, right: FolderListFieldValue) {
  if (field === 'state') return (STATE_ORDER.get(left) ?? 0) - (STATE_ORDER.get(right) ?? 0);
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (folderListFieldKind(field) === 'date') return String(left).localeCompare(String(right));
  return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: 'base' });
}

/** Sorts by a field that has no order of its own elsewhere. Nodes without a value come last either way. */
export function sortNodesByFolderListField(
  nodes: readonly Node[], field: FolderListTextField, direction: 'asc' | 'desc', data: FolderListFieldData
) {
  const entries = nodes.map((node) => ({
    node, title: readFolderListNodeTitle(node), value: readFolderListFieldValue(node, field, data)
  }));
  return entries.sort((left, right) => {
    if (left.value === null || right.value === null) {
      if (left.value !== right.value) return left.value === null ? 1 : -1;
    } else {
      const result = compareValues(field, left.value, right.value);
      if (result !== 0) return direction === 'asc' ? result : -result;
    }
    return compareValues('title', left.title, right.title) || left.node.id.localeCompare(right.node.id);
  }).map((entry) => entry.node);
}
