import type { FolderListField, FolderListLayout, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import {
  FOLDER_LIST_READING_STATES,
  folderListFieldDay,
  folderListFieldKind,
  folderListFieldOfSortKey,
  type FolderListFieldValue,
  type FolderListTextField
} from '../../features/nodes/model/folderListFields';
import type { FolderListSortDirection, FolderListSortKey } from '../../features/nodes/model/folderListOrdering';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../shared/localization/translations';

const FIELD_LABELS: Record<FolderListField, TranslationKey> = {
  author: 'desktop.folderList.field.author',
  dateImported: 'desktop.sort.fallback.dateImported',
  dateLastOpened: 'desktop.sort.key.lastOpened',
  dateSaved: 'desktop.sort.key.dateModified',
  dives: 'desktop.folderList.field.dives',
  excerpts: 'desktop.folderList.field.excerpts',
  image: 'desktop.folderList.field.image',
  items: 'desktop.folderList.field.items',
  lastHandled: 'desktop.folderList.field.lastHandled',
  location: 'desktop.folderList.field.location',
  nextAt: 'desktop.folderList.field.nextAt',
  opening: 'desktop.folderList.field.opening',
  priority: 'desktop.folderList.field.priority',
  reads: 'desktop.folderList.field.reads',
  state: 'desktop.folderList.field.state',
  title: 'desktop.folderList.field.title',
  virtuals: 'desktop.folderList.field.virtuals'
};
const STATE_LABELS: Record<(typeof FOLDER_LIST_READING_STATES)[number], TranslationKey> = {
  active: 'desktop.folderList.state.active',
  dismissed: 'desktop.folderList.state.dismissed',
  locked: 'desktop.folderList.state.locked',
  shelved: 'desktop.folderList.state.shelved',
  unhandled: 'desktop.folderList.state.unhandled'
};
const LAYOUT_LABELS: Record<FolderListLayout, TranslationKey> = {
  cards: 'desktop.folderList.view.cards',
  list: 'desktop.folderList.view.list',
  table: 'desktop.folderList.view.table'
};
const COUNT_LABELS: Partial<Record<FolderListTextField, [one: TranslationKey, many: TranslationKey]>> = {
  excerpts: ['desktop.folderList.count.excerpt', 'desktop.folderList.count.excerpts'],
  items: ['desktop.folderList.count.item', 'desktop.folderList.count.items'],
  reads: ['desktop.folderList.count.read', 'desktop.folderList.count.reads']
};

export const folderListFieldLabel = (field: FolderListField, t: Translate) => t(FIELD_LABELS[field]);
export const folderListLayoutLabel = (layout: FolderListLayout, t: Translate) => t(LAYOUT_LABELS[layout]);

/** Unnamed built-in starter views keep localized sample names matching their layout until renamed. */
export function folderListViewLabel(view: { id: string; look: FolderListViewLook }, t: Translate) {
  if (view.look.name) return view.look.name;
  if (view.look.layout === 'table') return t('desktop.folderList.view.sample.table');
  if (view.look.layout === 'cards') return t('desktop.folderList.view.sample.cards');
  return t('desktop.folderList.view.sample.list');
}

/** A value as people read it. Ordinary active/unread states stay blank in cells/lines and show full labels in filters. */
export function formatFolderListFieldValue(
  field: FolderListTextField, value: FolderListFieldValue, t: Translate, place: 'cell' | 'filter' | 'line' = 'line'
) {
  if (value === null || value === '' || value === undefined) return '';
  if (field === 'state') {
    if (place !== 'filter' && (value === 'active' || value === 'unhandled')) return '';
    return t(STATE_LABELS[value as keyof typeof STATE_LABELS]);
  }
  if (field === 'priority') return `P${value}`;
  const kind = folderListFieldKind(field);
  if (kind === 'date') return folderListFieldDay(value);
  if (kind === 'text') return String(value);
  if (!value) return '';
  const [one, many] = COUNT_LABELS[field]!;
  return place === 'cell' ? String(value) : t(value === 1 ? one : many, { count: String(value) });
}

export function folderListSortLabel(key: FolderListSortKey, t: Translate) {
  if (key === 'manual') return t('desktop.sort.key.manual');
  if (key === 'name') return t('desktop.sort.key.name');
  const field = folderListFieldOfSortKey(key);
  return field ? folderListFieldLabel(field, t) : t('desktop.nodeList.trash.sort.deletedTime');
}

/** The two directions of a field, the more useful one first; none for an order people set by hand. */
export function folderListSortDirections(key: FolderListSortKey, t: Translate): { label: string; value: FolderListSortDirection }[] {
  const field = folderListFieldOfSortKey(key);
  if (!field) return [];
  const kind = folderListFieldKind(field);
  if (kind === 'date') {
    return [{ label: t('desktop.sort.order.newest'), value: 'desc' }, { label: t('desktop.sort.order.oldest'), value: 'asc' }];
  }
  if (kind === 'number') {
    return [{ label: t('desktop.folderList.order.most'), value: 'desc' }, { label: t('desktop.folderList.order.fewest'), value: 'asc' }];
  }
  if (kind === 'enum') {
    return [{ label: t('desktop.folderList.order.forward'), value: 'asc' }, { label: t('desktop.folderList.order.backward'), value: 'desc' }];
  }
  return [{ label: t('desktop.sort.order.az'), value: 'asc' }, { label: t('desktop.sort.order.za'), value: 'desc' }];
}
