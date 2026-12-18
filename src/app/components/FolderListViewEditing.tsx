import { useState } from 'react';

import { CARDS_PER_ROW_OPTIONS, DEFAULT_CARDS_PER_ROW } from '../../../lib/platform/folderListViewContract';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  saveFolderListViewLook,
  useFolderListViewId,
  useFolderListViews
} from '../../shared/platform/desktop/folderListViewStore';
import {
  AppButton,
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { FolderListViewControls } from './FolderListViewControls';

/** The list's view with any unsaved edit applied, plus the controls to choose and edit it. */
export function useFolderListViewEditing(
  listId: string | undefined, nodesById: Record<string, Node>, trashedNodeIds: readonly string[] = []
) {
  const { viewByListId, views } = useFolderListViews();
  // A view this version does not know shows as the list.
  const viewId = useFolderListViewId(listId) === 'cards' ? 'cards' : 'list';
  const [draft, setDraft] = useState<{ cardsPerRow: number; listId: string } | null>(null);
  if (!listId) return { cardsPerRow: undefined, controls: null, editBar: null };

  const saved = views[viewId]?.cardsPerRow ?? DEFAULT_CARDS_PER_ROW;
  const controls = (onEdit?: () => void) => (
    <FolderListViewControls listId={listId} onChoose={() => setDraft(null)} onEdit={onEdit} viewId={viewId} />
  );
  if (viewId !== 'cards') return { cardsPerRow: undefined, controls: controls(), editBar: null };
  if (draft?.listId !== listId) {
    return { cardsPerRow: saved, controls: controls(() => setDraft({ cardsPerRow: saved, listId })), editBar: null };
  }

  const trashed = new Set(trashedNodeIds);
  const folderCount = Object.entries(viewByListId)
    .filter(([id, usedViewId]) => usedViewId === viewId && nodesById[id] && !trashed.has(id)).length;
  return {
    cardsPerRow: draft.cardsPerRow,
    controls: controls(),
    editBar: (
      <FolderListViewEditBar
        cardsPerRow={draft.cardsPerRow}
        folderCount={folderCount}
        onCancel={() => setDraft(null)}
        onChangeCardsPerRow={(cardsPerRow) => setDraft({ cardsPerRow, listId })}
        onSave={() => {
          saveFolderListViewLook(viewId, { cardsPerRow: draft.cardsPerRow });
          setDraft(null);
        }}
      />
    )
  };
}

function FolderListViewEditBar(props: {
  cardsPerRow: number;
  folderCount: number;
  onCancel: () => void;
  onChangeCardsPerRow: (cardsPerRow: number) => void;
  onSave: () => void;
}) {
  const t = useTranslation();
  const countLabel = (count: number) => t('desktop.folderList.view.perRow.count', { count: String(count) });
  return (
    <div
      aria-label={t('desktop.folderList.view.edit')}
      className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed border-[rgb(var(--role-accent-rgb))] px-3 py-2 text-sm"
      role="group"
    >
      <span className="text-foreground/58">{t('desktop.folderList.view.perRow')}</span>
      <AppDropdownMenu>
        <AppDropdownMenuTrigger asChild>
          <AppButton aria-label={`${t('desktop.folderList.view.perRow')} ${countLabel(props.cardsPerRow)}`} size="sm" variant="ghost">
            {countLabel(props.cardsPerRow)}
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 16 16">
              <path d="m4.5 6.5 3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.1" />
            </svg>
          </AppButton>
        </AppDropdownMenuTrigger>
        <AppDropdownMenuContent align="start" sideOffset={4}>
          {CARDS_PER_ROW_OPTIONS.map((count) => (
            <AppDropdownMenuCheckItem checked={count === props.cardsPerRow} key={count} onSelect={() => props.onChangeCardsPerRow(count)}>
              {countLabel(count)}
            </AppDropdownMenuCheckItem>
          ))}
        </AppDropdownMenuContent>
      </AppDropdownMenu>
      <div className="ml-auto flex items-center gap-2">
        <AppButton onClick={props.onCancel} size="sm" variant="ghost">{t('common.cancel')}</AppButton>
        <AppButton onClick={props.onSave} size="sm">
          {props.folderCount > 1
            ? t('desktop.folderList.view.saveToFolders', { count: String(props.folderCount) })
            : t('desktop.folderList.view.save')}
        </AppButton>
      </div>
    </div>
  );
}
