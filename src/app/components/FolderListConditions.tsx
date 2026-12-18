import { folderListFieldKind, type FolderListTextField } from '../../features/nodes/model/folderListFields';
import type { FolderListFilter } from '../../features/nodes/model/folderListFilters';
import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';

import { folderListFieldLabel, formatFolderListFieldValue } from './folderListFieldLabels';

function describeFilter(field: FolderListTextField, filter: FolderListFilter, t: Translate) {
  if (filter.values?.length) {
    return filter.values.map((value) => value ? formatFolderListFieldValue(field, value, t) : t('desktop.folderList.filter.empty')).join(' / ');
  }
  if (filter.contains) return t('desktop.folderList.filter.containsValue', { value: filter.contains.trim() });
  const isNumber = folderListFieldKind(field) === 'number';
  return [
    filter.from && t(isNumber ? 'desktop.folderList.filter.leastValue' : 'desktop.folderList.filter.fromValue', { value: filter.from }),
    filter.to && t(isNumber ? 'desktop.folderList.filter.mostValue' : 'desktop.folderList.filter.toValue', { value: filter.to })
  ].filter(Boolean).join(' · ');
}

/** Filters that no visible table heading shows, so nothing is left out of the list without a sign of it. */
export function FolderListConditions({ conditions, onRemove }: {
  conditions: [FolderListTextField, FolderListFilter][];
  onRemove: (field: FolderListTextField) => void;
}) {
  const t = useTranslation();
  if (conditions.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--role-content-line)] py-2 text-[13px] text-foreground/56">
      {t('desktop.folderList.filter.only')}
      {conditions.map(([field, filter]) => {
        const label = folderListFieldLabel(field, t);
        return (
          <button
            aria-label={t('desktop.folderList.filter.remove', { label })}
            className="max-w-full truncate rounded-md bg-foreground/[0.07] px-2 py-0.5 text-foreground/78 hover:text-foreground"
            key={field} onClick={() => onRemove(field)} type="button"
          >
            {label}: {describeFilter(field, filter, t)} ✕
          </button>
        );
      })}
    </div>
  );
}
