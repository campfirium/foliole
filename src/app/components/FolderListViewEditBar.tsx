import type { ReactNode } from 'react';

import {
  CARDS_PER_ROW_OPTIONS,
  FOLDER_LIST_LAYOUTS,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import { canSaveFolderListLook, listFolderListFields, withFolderListField } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { FolderListAddField } from './FolderListAddField';
import { folderListLayoutLabel } from './folderListFieldLabels';
import { FolderListSortMenu } from './FolderListSortMenu';
import { FolderListChevronIcon } from './FolderListViewIcons';
import type { FolderListSortChoice } from './useRememberedFolderListSort';

function Choice<T extends number | string>({ label, onChoose, options, value }: {
  label: string; onChoose: (value: T) => void; options: readonly { label: string; value: T }[]; value: T;
}) {
  const current = options.find((option) => option.value === value)?.label ?? '';
  return (
    <Setting label={label}>
      <AppDropdownMenu>
        <AppDropdownMenuTrigger asChild>
          <button
            aria-label={`${label} ${current}`}
            className="inline-flex h-8 items-center gap-2 font-medium text-foreground/72 transition-colors hover:text-foreground"
            type="button"
          >
            {current}<FolderListChevronIcon />
          </button>
        </AppDropdownMenuTrigger>
        <AppDropdownMenuContent align="start">
          {options.map((option) => (
            <AppDropdownMenuCheckItem checked={option.value === value} key={option.value} onSelect={() => onChoose(option.value)}>
              {option.label}
            </AppDropdownMenuCheckItem>
          ))}
        </AppDropdownMenuContent>
      </AppDropdownMenu>
    </Setting>
  );
}

function Setting({ children, label }: { children: ReactNode; label: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className="text-foreground/50">{label}</span>{children}</span>;
}

/** The settings of the view being edited, above the part that is edited in place. */
export function FolderListViewEditBar({ folderCount, look, onCancel, onChange, onSave, sort }: {
  folderCount: number;
  look: FolderListViewLook;
  onCancel: () => void;
  onChange: (patch: Partial<FolderListViewLook>) => void;
  onSave: () => void;
  sort: FolderListSortChoice;
}) {
  const t = useTranslation();
  return (
    <div
      aria-label={t('desktop.folderList.view.edit')}
      className="relative mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 py-1.5 text-sm"
      data-view-edit="bar"
      role="group"
    >
      <Choice
        label={t('desktop.folderList.view.layout')} onChoose={(layout) => onChange({ layout })}
        options={FOLDER_LIST_LAYOUTS.map((value) => ({ label: folderListLayoutLabel(value, t), value }))} value={look.layout}
      />
      {look.layout === 'cards' ? (
        <Choice
          label={t('desktop.folderList.view.perRow')} onChoose={(cardsPerRow) => onChange({ cardsPerRow })}
          options={CARDS_PER_ROW_OPTIONS.map((value) => (
            { label: t('desktop.folderList.view.perRow.count', { count: String(value) }), value: value as number }
          ))}
          value={look.cardsPerRow}
        />
      ) : null}
      <Setting label={t('desktop.folderList.view.sort')}>
        <FolderListSortMenu isDefault onChange={(next) => onChange({ sort: next })} sort={sort} />
      </Setting>
      {look.layout === 'table' ? (
        <FolderListAddField
          onAdd={(field) => onChange({ lines: withFolderListField(look.lines, field) })} used={listFolderListFields(look.lines)}
        />
      ) : null}
      <div className="ml-auto flex items-center gap-2">
        <AppButton onClick={onCancel} size="sm" variant="ghost">{t('common.cancel')}</AppButton>
        <AppButton disabled={!canSaveFolderListLook(look)} onClick={onSave} size="sm">
          {folderCount > 1
            ? t('desktop.folderList.view.saveToFolders', { count: String(folderCount) })
            : t('desktop.folderList.view.save')}
        </AppButton>
      </div>
    </div>
  );
}
