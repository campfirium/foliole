import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { PUSH_QUEUE_PRIORITIES } from '../../../lib/core/review/unifiedPushQueueRules';
import { copyNodeLink, resolveCopyableNodeLink } from '../../features/nodes/nodeLinkCopy';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { appFloatingSurfaceClassName } from '../../shared/ui';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';

import { POSTPONE_DAY_OPTIONS } from './folderListPickTargets';
import type { useFolderListPickActions } from './useFolderListPickActions';

type BulkActions = ReturnType<typeof useFolderListPickActions>;
type SubView = 'root' | 'postpone' | 'priority' | 'sequential';

export interface FolderListContextMenuState {
  nodeId: string;
  x: number;
  y: number;
}

function MenuItem({ children, danger = false, disabled = false, onClick }: {
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-[13px] transition-colors ${
        disabled
          ? 'cursor-default text-foreground/34'
          : danger
            ? 'text-destructive hover:bg-destructive/10'
            : 'text-foreground hover:bg-[rgb(var(--role-ink-rgb)/0.06)]'
      }`}
      disabled={disabled}
      onClick={onClick}
      role="menuitem"
      type="button"
    >
      {children}
    </button>
  );
}

function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2 pb-0.5 pt-1.5 text-[11px] font-medium text-foreground/45">{children}</div>;
}

function MenuSep() {
  return <div className="my-1 h-px bg-[var(--role-content-line)]" role="separator" />;
}

function SubItems({ actions, onBack, onClose, subView }: {
  actions: BulkActions;
  onBack: () => void;
  onClose: () => void;
  subView: Exclude<SubView, 'root'>;
}) {
  const t = useTranslation();
  const run = (fn: () => unknown) => () => { onClose(); void fn(); };
  return (
    <>
      <MenuItem onClick={onBack}><span>‹ {t('desktop.folderList.pick.back')}</span></MenuItem>
      <MenuSep />
      {subView === 'postpone' ? POSTPONE_DAY_OPTIONS.map((days) => (
        <MenuItem key={days} onClick={run(() => actions.postpone(days))}>
          {days === 1 ? t('desktop.folderList.pick.postpone.oneDay') : t('desktop.folderList.pick.postpone.days', { count: String(days) })}
        </MenuItem>
      )) : subView === 'sequential' ? (
        <>
          <MenuItem onClick={run(() => actions.setSequentialReading(true))}>{t('desktop.folderList.pick.sequential.enable')}</MenuItem>
          <MenuItem onClick={run(() => actions.setSequentialReading(false))}>{t('desktop.folderList.pick.sequential.disable')}</MenuItem>
        </>
      ) : (
        <>
          {PUSH_QUEUE_PRIORITIES.map((priority) => (
            <MenuItem key={priority} onClick={run(() => actions.setPriority(priority))}>
              {priority === 0 ? t('desktop.nodeReview.priority.p0') : `P${priority}`}
            </MenuItem>
          ))}
          <MenuSep />
          <MenuItem onClick={run(() => actions.setPriority(null))}>{t('desktop.folderList.pick.clearPriority')}</MenuItem>
        </>
      )}
    </>
  );
}

function RootItems({ actions, nodeId, onAddToDive, onAddToIndex, onClose, onOpen, onSelectAll, onSubView, pickedCount }: {
  actions: BulkActions;
  nodeId: string;
  onAddToDive: (() => void) | undefined;
  onAddToIndex: () => void;
  onClose: () => void;
  onOpen: (nodeId: string) => void;
  onSelectAll: () => void;
  onSubView: (view: Exclude<SubView, 'root'>) => void;
  pickedCount: number;
}) {
  const t = useTranslation();
  const { targets } = actions;
  const run = (fn: () => unknown) => () => { onClose(); void fn(); };
  return (
    <>
      {pickedCount <= 1 ? (
        <>
          <MenuItem onClick={run(() => onOpen(nodeId))}>{t('desktop.folderList.pick.open')}</MenuItem>
          {resolveCopyableNodeLink(nodeId) ? (
            <MenuItem onClick={run(() => copyNodeLink(nodeId, t))}>{t('desktop.command.copyLink')}</MenuItem>
          ) : null}
          <MenuSep />
        </>
      ) : null}
      <MenuLabel>{t('desktop.folderList.pick.group.organize')}</MenuLabel>
      {actions.move ? (
        <MenuItem disabled={targets.move.length === 0} onClick={run(() => actions.move?.())}>{t('desktop.folderList.pick.move')}</MenuItem>
      ) : null}
      <MenuItem onClick={run(onAddToIndex)}>{t('desktop.folderList.pick.addToIndex')}</MenuItem>
      {onAddToDive ? <MenuItem onClick={run(onAddToDive)}>{t('desktop.folderList.pick.addToDive')}</MenuItem> : null}
      <MenuSep />
      <MenuLabel>{t('desktop.folderList.pick.group.reading')}</MenuLabel>
      <MenuItem disabled={targets.postpone.length === 0} onClick={() => onSubView('postpone')}>
        <span>{t('desktop.folderList.pick.postpone')}</span><span aria-hidden="true">›</span>
      </MenuItem>
      {targets.shelve.length > 0 ? <MenuItem onClick={run(() => actions.shelve())}>{t('desktop.folderList.pick.shelve')}</MenuItem> : null}
      {targets.unshelve.length > 0 ? <MenuItem onClick={run(() => actions.unshelve())}>{t('desktop.folderList.pick.unshelve')}</MenuItem> : null}
      <MenuItem disabled={targets.dismiss.length === 0} onClick={run(() => actions.dismiss())}>{t('desktop.folderList.pick.dismiss')}</MenuItem>
      <MenuItem disabled={targets.relearn.length === 0} onClick={run(() => actions.relearn())}>{t('desktop.folderList.pick.relearn')}</MenuItem>
      <MenuItem onClick={() => onSubView('priority')}>
        <span>{t('desktop.folderList.pick.priority')}</span><span aria-hidden="true">›</span>
      </MenuItem>
      <MenuItem disabled={targets.sequential.length === 0} onClick={() => onSubView('sequential')}>
        <span>{t('desktop.folderList.pick.sequential')}</span><span aria-hidden="true">›</span>
      </MenuItem>
      <MenuSep />
      <MenuItem onClick={run(onSelectAll)}>{t('desktop.folderList.pick.all')}</MenuItem>
      <MenuItem danger disabled={targets.delete.length === 0} onClick={run(() => actions.remove())}>{t('desktop.folderList.pick.delete')}</MenuItem>
    </>
  );
}

/** Right-click context menu over list, table, or card entries (handles both single and multi-selection). */
export function FolderListContextMenu(props: {
  actions: BulkActions;
  menu: FolderListContextMenuState | null;
  onAddToDive: (() => void) | undefined;
  onAddToIndex: () => void;
  onClose: () => void;
  onOpen: (nodeId: string) => void;
  onSelectAll: () => void;
  pickedCount: number;
}) {
  const t = useTranslation();
  const [subView, setSubView] = useState<SubView>('root');
  useEffect(() => { setSubView('root'); }, [props.menu]);
  useDismissibleSurface({ enabled: Boolean(props.menu), onDismiss: props.onClose });
  if (!props.menu) return null;
  const left = Math.max(8, Math.min(window.innerWidth - 224, props.menu.x));
  const top = Math.max(8, Math.min(window.innerHeight - 392, props.menu.y));

  return createPortal(
    <>
      <div className="fixed inset-0 z-modal" onClick={props.onClose} onContextMenu={(event) => { event.preventDefault(); props.onClose(); }} />
      <div
        aria-label={t('desktop.folderList.pick.actions')}
        className={appFloatingSurfaceClassName('popover', 'fixed z-modal min-w-[208px] p-1')}
        data-testid="folder-list-context-menu"
        role="menu"
        style={{ left, top }}
      >
        {subView !== 'root' ? (
          <SubItems actions={props.actions} onBack={() => setSubView('root')} onClose={props.onClose} subView={subView} />
        ) : (
          <RootItems {...props} nodeId={props.menu.nodeId} onSubView={setSubView} />
        )}
      </div>
    </>,
    document.body
  );
}
