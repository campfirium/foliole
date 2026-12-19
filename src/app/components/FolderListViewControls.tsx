import { useState } from 'react';

import { listFolderListViews } from '../../../lib/platform/folderListViewContract';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { manageFolderListView, saveFolderListViewLook } from '../../shared/platform/desktop/folderListViewStore';
import {
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuLabel,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger
} from '../../shared/ui';
import { requestAppConfirmation, requestAppTextInput } from '../../shared/ui/appConfirmation';

import { folderListViewLabel } from './folderListFieldLabels';
import { FolderListViewCallout, useFolderListViewCallout } from './FolderListViewCallout';
import { FolderListLayoutIcon } from './FolderListViewIcons';
import { countFoldersUsingView, type FolderListViewDraft } from './useFolderListViewDraft';

function triggerToneClass(isEditing: boolean, calloutVisible: boolean) {
  if (isEditing) return 'bg-[rgb(var(--role-ink-rgb)/0.08)] text-foreground';
  if (calloutVisible) return 'bg-[rgb(var(--role-accent-rgb)/0.14)] text-[rgb(var(--role-accent-rgb))]';
  return 'text-foreground/64 hover:bg-[rgb(var(--role-ink-rgb)/0.04)] hover:text-foreground';
}

/** Chooses this folder's view, and is the one place to edit, add, rename and delete views. */
export function FolderListViewControls({ draft, nodesById, trashedNodeIds }: {
  draft: FolderListViewDraft; nodesById: Record<string, Node>; trashedNodeIds: readonly string[];
}) {
  const t = useTranslation();
  const [managedId, setManagedId] = useState<string | null>(null);
  const views = listFolderListViews(draft.payload);
  const managed = views.find((view) => view.id === managedId);
  const label = folderListViewLabel(draft.view, t);
  const hasCustomName = Boolean(draft.view.look.name);
  const callout = useFolderListViewCallout(draft.isEditing);
  return (
    <div className="relative inline-flex">
      <AppDropdownMenu onOpenChange={(open) => { if (open) callout.dismiss(); else setManagedId(null); }}>
        <AppDropdownMenuTrigger asChild>
          <button
            aria-label={t('desktop.folderList.view.current', { label })}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors ${
              hasCustomName ? 'px-2' : 'w-8'
            } ${triggerToneClass(draft.isEditing, callout.visible)}`}
            title={t('desktop.folderList.view.current', { label })}
            type="button"
          >
            <FolderListLayoutIcon layout={draft.view.look.layout} />
            {hasCustomName ? <span className="max-w-36 truncate">{label}</span> : null}
          </button>
        </AppDropdownMenuTrigger>
        <AppDropdownMenuContent
          align="end" className="app-scrollbar max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[232px] overflow-y-auto"
          sideOffset={8}
        >
          {managed ? (
            <ManageView
              isDefault={managed.id === draft.payload.defaultViewId} label={folderListViewLabel(managed, t)}
              folderCount={countFoldersUsingView(draft.payload, managed.id, nodesById, trashedNodeIds)}
              draft={draft} onBack={() => setManagedId(null)} view={managed}
            />
          ) : (
            <>
              {views.map((view) => (
                <ViewItem
                  checked={view.id === draft.view.id} isDefault={view.id === draft.payload.defaultViewId} key={view.id}
                  label={folderListViewLabel(view, t)} onChoose={() => draft.choose(view.id)} onManage={() => setManagedId(view.id)}
                />
              ))}
              <AppDropdownMenuSeparator />
              {draft.isEditing ? null : (
                <AppDropdownMenuItem onSelect={draft.edit}>{t('desktop.folderList.view.edit')}</AppDropdownMenuItem>
              )}
              <AppDropdownMenuItem onSelect={() => void createView(draft, t)}>{t('desktop.folderList.view.new')}</AppDropdownMenuItem>
            </>
          )}
        </AppDropdownMenuContent>
      </AppDropdownMenu>
      <FolderListViewCallout onDismiss={callout.dismiss} visible={callout.visible} />
    </div>
  );
}

async function createView(draft: FolderListViewDraft, t: ReturnType<typeof useTranslation>) {
  const name = await requestAppTextInput({
    inputLabel: t('desktop.folderList.view.name'), title: t('desktop.folderList.view.new')
  });
  if (name?.trim()) draft.create(name.trim());
}

function ViewItem({ checked, isDefault, label, onChoose, onManage }: {
  checked: boolean; isDefault: boolean; label: string; onChoose: () => void; onManage: () => void;
}) {
  const t = useTranslation();
  const defaultLabel = t('desktop.folderList.view.default');
  return (
    <AppDropdownMenuCheckItem
      aria-label={isDefault ? `${label}, ${defaultLabel}` : label} checked={checked}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowRight') return;
        event.preventDefault();
        onManage();
      }}
      onSelect={onChoose}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0 max-w-48 truncate">{label}</span>
        {isDefault ? <span className="text-ui-sm text-foreground/45">{defaultLabel}</span> : null}
        <button
          aria-label={t('desktop.folderList.view.manage', { label })}
          className="-my-1 ml-auto h-7 w-7 rounded-md text-foreground/50 hover:bg-foreground/[0.06] hover:text-foreground"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onManage();
          }}
          tabIndex={-1}
          type="button"
        >
          ⋯
        </button>
      </span>
    </AppDropdownMenuCheckItem>
  );
}

function ManageView({ draft, folderCount, isDefault, label, onBack, view }: {
  draft: FolderListViewDraft; folderCount: number; isDefault: boolean; label: string; onBack: () => void;
  view: ReturnType<typeof listFolderListViews>[number];
}) {
  const t = useTranslation();
  const rename = async () => {
    const name = await requestAppTextInput({
      defaultValue: label, inputLabel: t('desktop.folderList.view.name'), title: t('desktop.folderList.view.rename')
    });
    if (!name?.trim() || name.trim() === label) return;
    saveFolderListViewLook(view.id, { ...view.look, name: name.trim() });
    if (draft.view.id === view.id) draft.change({ name: name.trim() });
  };
  const remove = async () => {
    const confirmed = await requestAppConfirmation({
      confirmLabel: t('desktop.folderList.view.delete'),
      description: t('desktop.folderList.view.delete.description'),
      title: t('desktop.folderList.view.delete.title', { label })
    });
    if (!confirmed) return;
    if (draft.view.id === view.id) draft.cancel();
    manageFolderListView('remove', view.id);
  };
  return (
    <>
      <AppDropdownMenuItem
        onSelect={(event) => {
          event.preventDefault();
          onBack();
        }}
      >
        <span aria-hidden="true">‹</span><span className="max-w-48 truncate">{label}</span>
      </AppDropdownMenuItem>
      <AppDropdownMenuLabel>{t('desktop.folderList.view.usedBy', { count: String(folderCount) })}</AppDropdownMenuLabel>
      <AppDropdownMenuSeparator />
      <AppDropdownMenuItem onSelect={() => void rename()}>{t('desktop.folderList.view.rename')}</AppDropdownMenuItem>
      <AppDropdownMenuItem disabled={isDefault} onSelect={() => manageFolderListView('setDefault', view.id)}>
        {t('desktop.folderList.view.setDefault')}
      </AppDropdownMenuItem>
      <AppDropdownMenuItem disabled={isDefault} onSelect={() => void remove()}>{t('desktop.folderList.view.delete')}</AppDropdownMenuItem>
    </>
  );
}
