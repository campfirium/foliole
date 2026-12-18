import {
  folderListFieldDay,
  folderListFieldKind,
  readFolderListFieldValue,
  type FolderListFieldData,
  type FolderListTextField
} from './folderListFields';
import type { Node } from './nodeTypes';

/** What a table column keeps. An empty string in `values` stands for nodes without a value. */
export interface FolderListFilter {
  contains?: string;
  from?: string;
  to?: string;
  values?: string[];
}
export type FolderListFilters = Partial<Record<FolderListTextField, FolderListFilter>>;

export function isFolderListFilterActive(filter: FolderListFilter | undefined) {
  return Boolean(filter && (filter.contains?.trim() || filter.from || filter.to || filter.values?.length));
}

export function activeFolderListFilters(filters: FolderListFilters) {
  return (Object.entries(filters) as [FolderListTextField, FolderListFilter][])
    .filter(([, filter]) => isFolderListFilterActive(filter));
}

/** Removes the entry once nothing is left to filter by. */
export function withFolderListFilter(filters: FolderListFilters, field: FolderListTextField, filter: FolderListFilter) {
  const next = { ...filters };
  if (isFolderListFilterActive(filter)) next[field] = filter;
  else delete next[field];
  return next;
}

function matches(node: Node, field: FolderListTextField, filter: FolderListFilter, data: FolderListFieldData) {
  const value = readFolderListFieldValue(node, field, data);
  const kind = folderListFieldKind(field);
  if (kind === 'enum') return !filter.values?.length || filter.values.includes(String(value ?? ''));
  if (kind === 'text') {
    const wanted = filter.contains?.trim().toLocaleLowerCase();
    return !wanted || String(value ?? '').toLocaleLowerCase().includes(wanted);
  }
  if (kind === 'number') {
    const count = Number(value ?? 0);
    return (!filter.from || count >= Number(filter.from)) && (!filter.to || count <= Number(filter.to));
  }
  const day = folderListFieldDay(value);
  return Boolean(day) && (!filter.from || day >= filter.from) && (!filter.to || day <= filter.to);
}

export function filterNodesByFolderListFields(nodes: Node[], filters: FolderListFilters, data: FolderListFieldData) {
  const active = activeFolderListFilters(filters);
  return active.length === 0
    ? nodes
    : nodes.filter((node) => active.every(([field, filter]) => matches(node, field, filter, data)));
}

/** The values a column holds, with how many nodes have each, for choosing which to keep. */
export function countFolderListFieldValues(nodes: readonly Node[], field: FolderListTextField, data: FolderListFieldData) {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    const value = String(readFolderListFieldValue(node, field, data) ?? '');
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}
