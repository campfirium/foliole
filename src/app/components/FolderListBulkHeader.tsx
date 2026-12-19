import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../shared/localization/translations';
import { AppButton } from '../../shared/ui';

import { FolderListBulkActionsMenu } from './FolderListBulkActionsMenu';
import { FolderListSelectAllBox } from './FolderListPickBox';
import type { FolderListPickAction, FolderListPickResult, useFolderListPickActions } from './useFolderListPickActions';
import type { FolderListPicking } from './useFolderListPicking';

const RESULT_LABELS: Record<FolderListPickAction, TranslationKey> = {
  delete: 'desktop.folderList.pick.done.delete',
  dismiss: 'desktop.folderList.pick.done.dismiss',
  move: 'desktop.folderList.pick.done.move',
  postpone: 'desktop.folderList.pick.done.postpone',
  priority: 'desktop.folderList.pick.done.priority',
  relearn: 'desktop.folderList.pick.done.relearn',
  sequential: 'desktop.folderList.pick.done.sequential',
  shelve: 'desktop.folderList.pick.done.shelve',
  unshelve: 'desktop.folderList.pick.done.unshelve'
};

/** Inline undo pill rendered in either the bulk header or the restored folder header right after an action. */
export function FolderListPickUndoNotice({ onDismiss, result }: {
  onDismiss: () => void;
  result: FolderListPickResult | null;
}) {
  const t = useTranslation();
  if (!result) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-foreground/[0.05] px-2 py-0.5 text-[12.5px] text-foreground/78">
      <span role="status">{t(RESULT_LABELS[result.action], { count: String(result.count) })}</span>
      <button
        className="font-medium text-[rgb(var(--role-accent-rgb))] hover:underline"
        onClick={() => {
          result.undo();
          onDismiss();
        }}
        type="button"
      >
        {t('desktop.folderList.pick.undo')}
      </button>
    </span>
  );
}

/** Replaces the folder header row in place whenever one or more items are selected. */
export function FolderListBulkHeader({ actions, onAddToDive, onAddToIndex, picking }: {
  actions: ReturnType<typeof useFolderListPickActions>;
  onAddToDive: (() => void) | undefined;
  onAddToIndex: () => void;
  picking: FolderListPicking;
}) {
  const t = useTranslation();
  return (
    <div
      aria-label={t('desktop.folderList.pick')}
      className="folder-list-header relative flex flex-wrap items-center gap-3 border-b border-transparent pb-3"
      role="toolbar"
    >
      <div className="flex items-center gap-1">
        <FolderListSelectAllBox
          allPicked={picking.allPicked}
          onToggle={picking.toggleAll}
          somePicked={picking.somePicked}
        />
        <span className="text-[13px] font-medium tabular-nums text-foreground">
          {t('desktop.folderList.pick.count', { count: String(picking.pickedIds.length) })}
        </span>
      </div>
      <FolderListBulkActionsMenu actions={actions} onAddToDive={onAddToDive} onAddToIndex={onAddToIndex} />
      <div className="ml-auto flex items-center gap-2">
        <FolderListPickUndoNotice onDismiss={actions.dismissResult} result={actions.result} />
        <AppButton onClick={picking.clear} size="sm" variant="ghost">{t('common.cancel')}</AppButton>
      </div>
    </div>
  );
}
