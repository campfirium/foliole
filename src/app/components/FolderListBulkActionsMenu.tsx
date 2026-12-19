import { useState } from 'react';

import { PUSH_QUEUE_PRIORITIES } from '../../../lib/core/review/unifiedPushQueueRules';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuLabel,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { POSTPONE_DAY_OPTIONS } from './folderListPickTargets';
import { FolderListChevronIcon } from './FolderListViewIcons';
import type { useFolderListPickActions } from './useFolderListPickActions';

type BulkActions = ReturnType<typeof useFolderListPickActions>;
type SubView = 'root' | 'postpone' | 'priority' | 'sequential';

function BackItem({ onBack }: { onBack: () => void }) {
  const t = useTranslation();
  return (
    <>
      <AppDropdownMenuItem onSelect={(event) => { event.preventDefault(); onBack(); }}>
        <span aria-hidden="true" className="mr-1 text-foreground/50">‹</span>
        {t('desktop.folderList.pick.back')}
      </AppDropdownMenuItem>
      <AppDropdownMenuSeparator />
    </>
  );
}

function SubMenuContent({ actions, onBack, subView }: { actions: BulkActions; onBack: () => void; subView: Exclude<SubView, 'root'> }) {
  const t = useTranslation();
  if (subView === 'postpone') {
    return (
      <>
        <BackItem onBack={onBack} />
        {POSTPONE_DAY_OPTIONS.map((days) => (
          <AppDropdownMenuItem key={days} onSelect={() => void actions.postpone(days)}>
            {days === 1 ? t('desktop.folderList.pick.postpone.oneDay') : t('desktop.folderList.pick.postpone.days', { count: String(days) })}
          </AppDropdownMenuItem>
        ))}
      </>
    );
  }
  if (subView === 'sequential') {
    return (
      <>
        <BackItem onBack={onBack} />
        <AppDropdownMenuItem onSelect={() => void actions.setSequentialReading(true)}>
          {t('desktop.folderList.pick.sequential.enable')}
        </AppDropdownMenuItem>
        <AppDropdownMenuItem onSelect={() => void actions.setSequentialReading(false)}>
          {t('desktop.folderList.pick.sequential.disable')}
        </AppDropdownMenuItem>
      </>
    );
  }
  return (
    <>
      <BackItem onBack={onBack} />
      {PUSH_QUEUE_PRIORITIES.map((priority) => (
        <AppDropdownMenuItem key={priority} onSelect={() => actions.setPriority(priority)}>
          {priority === 0 ? t('desktop.nodeReview.priority.p0') : `P${priority}`}
        </AppDropdownMenuItem>
      ))}
      <AppDropdownMenuSeparator />
      <AppDropdownMenuItem onSelect={() => actions.setPriority(null)}>
        {t('desktop.folderList.pick.clearPriority')}
      </AppDropdownMenuItem>
    </>
  );
}

function RootMenuContent({ actions, onAddToDive, onAddToIndex, onSubView }: {
  actions: BulkActions;
  onAddToDive: (() => void) | undefined;
  onAddToIndex: () => void;
  onSubView: (view: Exclude<SubView, 'root'>) => void;
}) {
  const t = useTranslation();
  const { targets } = actions;
  const openSub = (view: Exclude<SubView, 'root'>) => (event: Event) => {
    event.preventDefault();
    onSubView(view);
  };
  return (
    <>
      <AppDropdownMenuLabel>{t('desktop.folderList.pick.group.organize')}</AppDropdownMenuLabel>
      {actions.move ? (
        <AppDropdownMenuItem disabled={targets.move.length === 0} onSelect={() => void actions.move?.()}>
          {t('desktop.folderList.pick.move')}
        </AppDropdownMenuItem>
      ) : null}
      <AppDropdownMenuItem onSelect={onAddToIndex}>{t('desktop.folderList.pick.addToIndex')}</AppDropdownMenuItem>
      {onAddToDive ? <AppDropdownMenuItem onSelect={onAddToDive}>{t('desktop.folderList.pick.addToDive')}</AppDropdownMenuItem> : null}

      <AppDropdownMenuSeparator />
      <AppDropdownMenuLabel>{t('desktop.folderList.pick.group.reading')}</AppDropdownMenuLabel>
      <AppDropdownMenuItem className="justify-between" disabled={targets.postpone.length === 0} onSelect={openSub('postpone')}>
        {t('desktop.folderList.pick.postpone')}<span aria-hidden="true">›</span>
      </AppDropdownMenuItem>
      {targets.shelve.length > 0 ? (
        <AppDropdownMenuItem onSelect={() => void actions.shelve()}>{t('desktop.folderList.pick.shelve')}</AppDropdownMenuItem>
      ) : null}
      {targets.unshelve.length > 0 ? (
        <AppDropdownMenuItem onSelect={() => void actions.unshelve()}>{t('desktop.folderList.pick.unshelve')}</AppDropdownMenuItem>
      ) : null}
      <AppDropdownMenuItem disabled={targets.dismiss.length === 0} onSelect={() => void actions.dismiss()}>
        {t('desktop.folderList.pick.dismiss')}
      </AppDropdownMenuItem>
      <AppDropdownMenuItem disabled={targets.relearn.length === 0} onSelect={() => void actions.relearn()}>
        {t('desktop.folderList.pick.relearn')}
      </AppDropdownMenuItem>
      <AppDropdownMenuItem className="justify-between" onSelect={openSub('priority')}>
        {t('desktop.folderList.pick.priority')}<span aria-hidden="true">›</span>
      </AppDropdownMenuItem>
      <AppDropdownMenuItem className="justify-between" disabled={targets.sequential.length === 0} onSelect={openSub('sequential')}>
        {t('desktop.folderList.pick.sequential')}<span aria-hidden="true">›</span>
      </AppDropdownMenuItem>

      <AppDropdownMenuSeparator />
      <AppDropdownMenuItem className="text-destructive focus:text-destructive" disabled={targets.delete.length === 0} onSelect={actions.remove}>
        {t('desktop.folderList.pick.delete')}
      </AppDropdownMenuItem>
    </>
  );
}

/** Single grouped Actions dropdown containing every batch-applicable command for selected topics. */
export function FolderListBulkActionsMenu({ actions, onAddToDive, onAddToIndex }: {
  actions: BulkActions;
  onAddToDive: (() => void) | undefined;
  onAddToIndex: () => void;
}) {
  const t = useTranslation();
  const [subView, setSubView] = useState<SubView>('root');
  return (
    <AppDropdownMenu onOpenChange={(open) => { if (!open) setSubView('root'); }}>
      <AppDropdownMenuTrigger asChild>
        <AppButton size="sm" variant="default">
          {t('desktop.folderList.pick.actions')}
          <FolderListChevronIcon />
        </AppButton>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="start" className="min-w-[200px]">
        {subView === 'root' ? (
          <RootMenuContent actions={actions} onAddToDive={onAddToDive} onAddToIndex={onAddToIndex} onSubView={setSubView} />
        ) : (
          <SubMenuContent actions={actions} onBack={() => setSubView('root')} subView={subView} />
        )}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
