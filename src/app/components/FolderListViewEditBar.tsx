import type { ReactNode } from 'react';

import {
  CARDS_PER_ROW_OPTIONS,
  FOLDER_LIST_DENSITIES,
  FOLDER_LIST_LAYOUTS,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import { canSaveFolderListLook } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuTrigger
} from '../../shared/ui';
import { requestAppTextInput } from '../../shared/ui/appConfirmation';

import { folderListLayoutLabel } from './folderListFieldLabels';
import { FolderListSortMenu } from './FolderListSortMenu';
import { FolderListChevronIcon, FolderListLayoutIcon } from './FolderListViewIcons';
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
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[13px] font-medium text-foreground/78 transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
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
  return <span className="inline-flex items-center gap-1 text-[13px]"><span className="text-foreground/50">{label}</span>{children}</span>;
}

function LayoutSwitcher({ layout, onChange }: { layout: FolderListViewLook['layout']; onChange: (next: FolderListViewLook['layout']) => void }) {
  const t = useTranslation();
  return (
    <div aria-label={t('desktop.folderList.view.layout')} className="inline-flex gap-0.5 rounded-lg bg-foreground/[0.06] p-0.5" role="group">
      {FOLDER_LIST_LAYOUTS.map((option) => {
        const active = layout === option;
        return (
          <button
            aria-pressed={active}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-colors ${
              active ? 'bg-[var(--role-content-bg)] font-medium text-foreground shadow-sm' : 'text-foreground/60 hover:text-foreground'
            }`}
            key={option}
            onClick={() => onChange(option)}
            type="button"
          >
            <FolderListLayoutIcon layout={option} />
            {folderListLayoutLabel(option, t)}
          </button>
        );
      })}
    </div>
  );
}

function EditActions({ folderCount, isNew, onCancel, onSave, onSaveAs, saveable }: {
  folderCount: number;
  isNew: boolean;
  onCancel: () => void;
  onSave: () => void;
  onSaveAs: (name: string) => void;
  saveable: boolean;
}) {
  const t = useTranslation();
  const handleSaveAs = async () => {
    const name = await requestAppTextInput({
      inputLabel: t('desktop.folderList.view.name'),
      title: t('desktop.folderList.view.saveAs')
    });
    if (name?.trim()) onSaveAs(name.trim());
  };
  return (
    <div className="ml-auto flex items-center gap-1.5">
      <AppButton onClick={onCancel} size="sm" variant="ghost">{t('common.cancel')}</AppButton>
      {isNew ? null : (
        <AppButton disabled={!saveable} onClick={() => void handleSaveAs()} size="sm" variant="default">
          {t('desktop.folderList.view.saveAs')}
        </AppButton>
      )}
      <AppButton
        disabled={!saveable}
        onClick={onSave}
        size="sm"
        title={folderCount > 1 ? t('desktop.folderList.view.usedBy', { count: String(folderCount) }) : undefined}
        variant="emphasis"
      >
        {t('desktop.folderList.view.save')}
      </AppButton>
    </div>
  );
}

/** Standalone edit settings bar above the highlighted in-place row, card, or table heading. */
export function FolderListViewEditBar({ folderCount, isNew, look, onCancel, onChange, onSave, onSaveAs, sort }: {
  folderCount: number;
  isNew: boolean;
  look: FolderListViewLook;
  onCancel: () => void;
  onChange: (patch: Partial<FolderListViewLook>) => void;
  onSave: () => void;
  onSaveAs: (name: string) => void;
  sort: FolderListSortChoice;
}) {
  const t = useTranslation();
  return (
    <div
      aria-label={t('desktop.folderList.view.edit')}
      className="mt-3.5 mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[rgb(var(--role-accent-rgb)/0.4)] bg-[rgb(var(--role-accent-rgb)/0.045)] px-3.5 py-2 text-sm"
      data-view-edit="bar"
      role="group"
    >
      <LayoutSwitcher layout={look.layout} onChange={(layout) => onChange({ layout })} />
      <Choice
        label={t('desktop.folderList.view.density')}
        onChoose={(density) => onChange({ density })}
        options={FOLDER_LIST_DENSITIES.map((value) => ({ label: t(`desktop.folderList.view.density.${value}`), value }))}
        value={look.density}
      />
      {look.layout === 'cards' ? (
        <Choice
          label={t('desktop.folderList.view.perRow')}
          onChoose={(cardsPerRow) => onChange({ cardsPerRow })}
          options={CARDS_PER_ROW_OPTIONS.map((value) => ({
            label: t('desktop.folderList.view.perRow.count', { count: String(value) }), value: value as number
          }))}
          value={look.cardsPerRow}
        />
      ) : null}
      <Setting label={t('desktop.folderList.view.sort')}>
        <FolderListSortMenu isDefault onChange={(next) => onChange({ sort: next })} sort={sort} />
      </Setting>
      <EditActions
        folderCount={folderCount}
        isNew={isNew}
        onCancel={onCancel}
        onSave={onSave}
        onSaveAs={onSaveAs}
        saveable={canSaveFolderListLook(look)}
      />
    </div>
  );
}
