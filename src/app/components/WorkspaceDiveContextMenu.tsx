import { Bell, FolderPlus, ListMinus, Play, Target, Trash2 } from 'lucide-react';
import { useContext } from 'react';

import { DIVE_SECTION_ROW_ID, type Dive } from '../../../lib/core/nodes/dive';
import { NodeCopyLinkContextMenuItem } from '../../features/nodes/components/NodeCopyLinkContextMenuItem';
import { NodeContextMenuItem } from '../../features/nodes/components/nodeListContextMenuPresentation';
import { NodeRenameContextMenuItem } from '../../features/nodes/components/NodeRenameContextMenuItem';
import { requestNodeRename } from '../../features/nodes/components/NodeTreeRowRename';
import { useReminderDraftRequest } from '../../features/settings/context/ReminderDraftRequest';
import { resolveDiveMembership } from '../../shared/diveMembership';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { getDesktopReminderRepository } from '../../shared/platform/desktop/desktopReminderRepository';
import { getDiveRepository } from '../../shared/platform/desktop/diveRepository';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger } from '../../shared/ui';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { ConvertDiveDirectoryMenuItem } from './ConvertDiveDirectoryMenuItem';
import { DiveFlowActionContext } from './diveFlowActionContext';
import type { DiveSourceSelection } from './useWorkspaceDiveRows';
import { removeWorkspaceDiveSource } from './workspaceDiveMutation';

export type DiveMenuContext = { id: string; left: number; top: number; source?: DiveSourceSelection };

function DiveFlowMenuItem({ dive, onClose }: { dive: Dive; onClose: () => void }) {
  const t = useTranslation();
  const openFlow = useContext(DiveFlowActionContext);
  const inThisDive = useWorkspaceStore(state => state.reviewSession.dive?.id === dive.id);
  if (!openFlow) return null;
  return (
    <NodeContextMenuItem icon={Play} onSelect={() => {
      onClose();
      const scope = inThisDive ? null : {
        id: dive.id,
        topicIds: resolveDiveMembership(useWorkspaceStore.getState(), dive).topics
      };
      void openFlow(scope);
    }}>
      {t(inThisDive ? 'desktop.nodeList.dive.returnToFlow' : 'desktop.nodeList.dive.startFlow')}
    </NodeContextMenuItem>
  );
}

function RemoveDiveSourceMenuItem({ source, onClose }: { source: DiveSourceSelection; onClose: () => void }) {
  const t = useTranslation();
  return (
    <NodeContextMenuItem icon={ListMinus} onSelect={() => {
      onClose();
      void removeWorkspaceDiveSource(source.diveId, source.nodeId, t('desktop.nodeList.addToDive.saveFailed'));
    }}>
      {t('desktop.nodeList.menu.removeFromDive')}
    </NodeContextMenuItem>
  );
}

export function DiveContextMenu(props: {
  context: DiveMenuContext; dive: Dive | undefined; onClose: () => void; onCreate: () => void; onSettings: (id: string) => void;
}) {
  const t = useTranslation();
  const { context, dive, onClose } = props;
  const reminderDraft = useReminderDraftRequest();
  const repository = getDiveRepository();
  return (
    <AppDropdownMenu onOpenChange={(open) => { if (!open) onClose(); }} open>
      <AppDropdownMenuTrigger asChild>
        <button aria-hidden="true" className="pointer-events-none fixed h-0 w-0 opacity-0"
          style={{ left: context.left, top: context.top }} type="button" />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="start" className="min-w-[224px] p-2"
        onCloseAutoFocus={(event) => event.preventDefault()} sideOffset={0}>
        {context.source ? <RemoveDiveSourceMenuItem source={context.source} onClose={onClose} /> : (
          <>
            {context.id === DIVE_SECTION_ROW_ID && repository?.create ? (
              <NodeContextMenuItem icon={FolderPlus} onSelect={() => { onClose(); props.onCreate(); }}>
                {t('desktop.nodeList.dive.create')}
              </NodeContextMenuItem>
            ) : null}
            {dive ? <DiveFlowMenuItem dive={dive} onClose={onClose} /> : null}
            {dive && repository?.saveTarget ? <NodeContextMenuItem icon={Target} onSelect={() => { onClose(); props.onSettings(dive.id); }}>
              {t('desktop.nodeList.dive.settings')}
            </NodeContextMenuItem> : null}
            {dive && reminderDraft && getDesktopReminderRepository() && <NodeContextMenuItem icon={Bell} onSelect={() => {
              onClose();
              reminderDraft.createForDive(dive);
            }}>{t('settings.reminders.createForDive')}</NodeContextMenuItem>}
            {props.dive ? <ConvertDiveDirectoryMenuItem nodeId={props.dive.id} target="index" onClose={onClose} /> : null}
            {!props.dive || repository?.rename ? (
              <NodeRenameContextMenuItem onSelect={() => { onClose(); requestNodeRename(context.id); }} />
            ) : null}
            {dive ? <NodeCopyLinkContextMenuItem nodeId={dive.id} /> : null}
            {props.dive ? <DeleteDiveMenuItem diveId={props.dive.id} onClose={onClose} /> : null}
          </>
        )}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

function DeleteDiveMenuItem(props: { diveId: string; onClose: () => void }) {
  const t = useTranslation();
  return <NodeContextMenuItem icon={Trash2} tone="destructive" onSelect={() => {
    props.onClose();
    useWorkspaceStore.getState().deleteNode(props.diveId);
  }}>
    {t('desktop.nodeList.menu.delete')}
  </NodeContextMenuItem>;
}
