import { useState } from 'react';

import { PUSH_QUEUE_PRIORITIES } from '../../../lib/core/review/unifiedPushQueueRules';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../shared/localization/translations';
import {
  AppButton,
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger
} from '../../shared/ui';
import type { CurrentViewTopicSnapshot } from '../currentViewTopicSnapshot';

import { AddToVirtualFolderDialog } from './AddToVirtualFolderDialog';
import { FolderListChevronIcon, FolderListPickIcon } from './FolderListViewIcons';
import { useFolderListPickActions, type FolderListPickResult } from './useFolderListPickActions';
import type { FolderListPicking } from './useFolderListPicking';
import { useWorkspaceAddToDive } from './WorkspaceAddToDive';

const RESULT_LABELS: Record<FolderListPickResult['action'], TranslationKey> = {
  delete: 'desktop.folderList.pick.done.delete',
  dismiss: 'desktop.folderList.pick.done.dismiss',
  move: 'desktop.folderList.pick.done.move',
  priority: 'desktop.folderList.pick.done.priority',
  shelve: 'desktop.folderList.pick.done.shelve'
};

/** Starts and ends picking; it sits in the margin so the header keeps its place. */
export function FolderListPickToggle({ picking }: { picking: FolderListPicking }) {
  const t = useTranslation();
  return (
    <button
      aria-label={t('desktop.folderList.pick')} aria-pressed={picking.isPicking}
      // In a narrow window the hidden back and forward buttons reach over this corner.
      className={`absolute -left-[30px] top-0.5 z-floating rounded-md p-1.5 text-foreground/54 hover:text-foreground ${picking.isPicking ? 'bg-foreground/10' : ''}`}
      onClick={picking.toggle} title={t('desktop.folderList.pick')} type="button"
    >
      <FolderListPickIcon />
    </button>
  );
}

export function FolderListPickBar({ onOpenMoveToNode, picking }: {
  onOpenMoveToNode: ((snapshots?: CurrentViewTopicSnapshot[]) => void) | undefined; picking: FolderListPicking;
}) {
  const t = useTranslation();
  const { pickedIds } = picking;
  const actions = useFolderListPickActions(pickedIds, onOpenMoveToNode);
  const addToDive = useWorkspaceAddToDive();
  const [indexedIds, setIndexedIds] = useState<string[] | null>(null);
  const { result } = actions;
  const isEmpty = pickedIds.length === 0;
  return (
    <>
      <div className="pointer-events-none sticky bottom-4 z-floating mt-auto flex justify-center pt-6">
        <div
          aria-label={t('desktop.folderList.pick')}
          className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-lg border border-[var(--app-control-border-color)] bg-[var(--app-floating-surface-bg)] px-2 py-1.5 text-sm shadow-popover"
          role="toolbar"
        >
          {result ? (
            <>
              <span className="px-2" role="status">{t(RESULT_LABELS[result.action], { count: String(result.count) })}</span>
              <AppButton
                onClick={() => {
                  result.undo();
                  actions.dismissResult();
                }}
                size="sm" variant="ghost"
              >
                {t('desktop.folderList.pick.undo')}
              </AppButton>
              <span aria-hidden="true" className="h-4 w-px bg-[var(--app-floating-divider-color)]" />
            </>
          ) : null}
          <span className="px-2 tabular-nums text-foreground/64">
            {t('desktop.folderList.pick.count', { count: String(pickedIds.length) })}
          </span>
          <AppButton onClick={picking.pickAll} size="sm" variant="ghost">{t('desktop.folderList.pick.all')}</AppButton>
          <AppButton disabled={isEmpty} onClick={picking.clear} size="sm" variant="ghost">{t('desktop.folderList.pick.clear')}</AppButton>
          {actions.move ? (
            <AppButton disabled={isEmpty} onClick={() => void actions.move?.()} size="sm" variant="ghost">{t('desktop.folderList.pick.move')}</AppButton>
          ) : null}
          <AppButton disabled={isEmpty} onClick={() => setIndexedIds(pickedIds)} size="sm" variant="ghost">
            {t('desktop.folderList.pick.addToIndex')}
          </AppButton>
          {addToDive.open ? (
            <AppButton disabled={isEmpty} onClick={() => addToDive.open?.(pickedIds)} size="sm" variant="ghost">
              {t('desktop.folderList.pick.addToDive')}
            </AppButton>
          ) : null}
          <MoreActions actions={actions} disabled={isEmpty} />
        </div>
      </div>
      {addToDive.dialog}
      {indexedIds ? <AddToVirtualFolderDialog onClose={() => setIndexedIds(null)} sourceIds={indexedIds} /> : null}
    </>
  );
}

function MoreActions({ actions, disabled }: { actions: ReturnType<typeof useFolderListPickActions>; disabled: boolean }) {
  const t = useTranslation();
  const [choosesPriority, setChoosesPriority] = useState(false);
  return (
    <AppDropdownMenu onOpenChange={(open) => { if (!open) setChoosesPriority(false); }}>
      <AppDropdownMenuTrigger asChild>
        <AppButton disabled={disabled} size="sm" variant="ghost">{t('desktop.folderList.field.more')}<FolderListChevronIcon /></AppButton>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end" side="top">
        {choosesPriority ? PUSH_QUEUE_PRIORITIES.map((priority) => (
          <AppDropdownMenuItem key={priority} onSelect={() => actions.setPriority(priority)}>
            {priority === 0 ? t('desktop.nodeReview.priority.p0') : `P${priority}`}
          </AppDropdownMenuItem>
        )) : (
          <>
            <AppDropdownMenuItem
              className="justify-between"
              onSelect={(event) => {
                event.preventDefault();
                setChoosesPriority(true);
              }}
            >
              {t('desktop.folderList.pick.priority')}<span aria-hidden="true">›</span>
            </AppDropdownMenuItem>
            <AppDropdownMenuItem onSelect={() => void actions.shelve()}>{t('desktop.folderList.pick.shelve')}</AppDropdownMenuItem>
            <AppDropdownMenuItem onSelect={() => void actions.dismiss()}>{t('desktop.folderList.pick.dismiss')}</AppDropdownMenuItem>
            <AppDropdownMenuSeparator />
            <AppDropdownMenuItem onSelect={actions.remove}>{t('desktop.folderList.pick.delete')}</AppDropdownMenuItem>
          </>
        )}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
