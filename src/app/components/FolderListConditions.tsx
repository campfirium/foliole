import { folderListFieldKind, type FolderListTextField } from '../../features/nodes/model/folderListFields';
import type { FolderListFilter } from '../../features/nodes/model/folderListFilters';
import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';

import { folderListFieldLabel, formatFolderListFieldValue } from './folderListFieldLabels';

function describeFilter(field: FolderListTextField, filter: FolderListFilter, t: Translate) {
  if (filter.values?.length) {
    return filter.values.map((value) => value ? formatFolderListFieldValue(field, value, t, 'filter') : t('desktop.folderList.filter.empty')).join(' / ');
  }
  if (filter.contains) return t('desktop.folderList.filter.containsValue', { value: filter.contains.trim() });
  const isNumber = folderListFieldKind(field) === 'number';
  return [
    filter.from && t(isNumber ? 'desktop.folderList.filter.leastValue' : 'desktop.folderList.filter.fromValue', { value: filter.from }),
    filter.to && t(isNumber ? 'desktop.folderList.filter.mostValue' : 'desktop.folderList.filter.toValue', { value: filter.to })
  ].filter(Boolean).join(' · ');
}

/** Active filter strip shown across List, Cards, and Table layouts whenever a filter is on. */
export function FolderListConditions({ conditions, onClearAll, onRemove }: {
  conditions: [FolderListTextField, FolderListFilter][];
  onClearAll?: () => void;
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
            className="max-w-full truncate rounded-sm bg-[rgb(var(--role-ink-rgb)/0.07)] px-2 py-0.5 text-foreground/78 transition-colors hover:bg-[rgb(var(--role-ink-rgb)/0.12)] hover:text-foreground"
            key={field} onClick={() => onRemove(field)} type="button"
          >
            {label}: {describeFilter(field, filter, t)} ✕
          </button>
        );
      })}
      {onClearAll && conditions.length > 1 ? (
        <button
          className="px-1.5 py-0.5 text-foreground/56 hover:text-foreground"
          onClick={onClearAll}
          type="button"
        >
          {t('desktop.folderList.filter.clearAll')}
        </button>
      ) : null}
    </div>
  );
}
