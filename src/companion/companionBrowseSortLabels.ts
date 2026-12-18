import type { FolderListSortKey } from '../features/nodes/model/folderListOrdering';
import type { useTranslation } from '../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../shared/localization/translations';

const SORT_LABEL_KEYS: Partial<Record<FolderListSortKey, TranslationKey>> = {
  dateDeleted: 'companion.browse.sort.dateDeleted',
  dateImported: 'companion.browse.sort.dateImported',
  dateLastOpened: 'companion.browse.sort.lastOpened',
  dateSaved: 'companion.browse.sort.dateModified',
  manual: 'companion.browse.sort.manual',
  name: 'companion.browse.sort.name'
};

/** Phones only offer the shared orders; anything else reads as the default one. */
export function companionSortLabelKey(key: FolderListSortKey): TranslationKey {
  return SORT_LABEL_KEYS[key] ?? 'companion.browse.sort.dateModified';
}

export function translateCompanionSortOrderLabel(label: string, t: ReturnType<typeof useTranslation>) {
  if (label === 'A -> Z') return t('companion.browse.sortOrder.az');
  if (label === 'Z -> A') return t('companion.browse.sortOrder.za');
  if (label === 'Manual order') return t('companion.browse.sortOrder.manual');
  if (label === 'Older -> Recent') return t('companion.browse.sortOrder.older');
  return t('companion.browse.sortOrder.recent');
}
