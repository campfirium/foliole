import { Bell, FolderPlus, ListMinus, Play, Settings2, Trash2 } from 'lucide-react';
import { useCallback, useContext, useEffect, useState, type MouseEvent } from 'react';

import { DIVE_SECTION_ROW_ID, type Dive } from '../../../lib/core/nodes/dive';
import { FolderSectionRows, useFolderSectionControl } from '../../features/nodes/components/FolderSectionStack';
import { NodeContextMenuItem } from '../../features/nodes/components/nodeListContextMenuPresentation';
import { getNodeListRowSpacing } from '../../features/nodes/components/nodeListRowSpacingSettings';
import { NodeRenameContextMenuItem } from '../../features/nodes/components/NodeRenameContextMenuItem';
import { NodeTreeRow } from '../../features/nodes/components/NodeTreeRow';
import { requestNodeRename } from '../../features/nodes/components/NodeTreeRowRename';
import type { WorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';
import { useReminderDraftRequest } from '../../features/settings/context/ReminderDraftRequest';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { resolveDiveMembership } from '../../shared/diveMembership';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { getDiveRepository } from '../../shared/platform/desktop/diveRepository';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../shared/platform/storage';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger } from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { ConvertDiveDirectoryMenuItem } from './ConvertDiveDirectoryMenuItem';
import { DiveFlowActionContext } from './diveFlowActionContext';
import { DiveSettingsDialog } from './DiveSettingsDialog';
import type { DiveSourceSelection } from './useWorkspaceDiveRows';
import { removeWorkspaceDiveSource, saveWorkspaceDive } from './workspaceDiveMutation';
import { toggleCollapsed } from './WorkspaceVirtualSectionRows';

const rootId = DIVE_SECTION_ROW_ID;
const rowId = (id: string) => `dive:${id}`;
type Context = { id: string; left: number; top: number; source?: DiveSourceSelection };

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

function DiveContextMenu(props: {
  context: Context; dive: Dive | undefined; onClose: () => void; onCreate: () => void; onSettings: (id: string) => void;
}) {
  const t = useTranslation();
  const { context, dive, onClose } = props;
  const reminderDraft = useReminderDraftRequest();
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
            {context.id === rootId ? (
              <NodeContextMenuItem icon={FolderPlus} onSelect={() => { onClose(); props.onCreate(); }}>
                {t('desktop.nodeList.dive.create')}
              </NodeContextMenuItem>
            ) : null}
            {dive ? <DiveFlowMenuItem dive={dive} onClose={onClose} /> : null}
            {dive ? <NodeContextMenuItem icon={Settings2} onSelect={() => { onClose(); props.onSettings(dive.id); }}>
              {t('desktop.nodeList.dive.settings')}
            </NodeContextMenuItem> : null}
            {dive && reminderDraft && <NodeContextMenuItem icon={Bell} onSelect={() => {
              onClose();
              reminderDraft.createForDive(dive);
            }}>{t('settings.reminders.createForDive')}</NodeContextMenuItem>}
            {props.dive ? <ConvertDiveDirectoryMenuItem nodeId={props.dive.id} target="index" onClose={onClose} /> : null}
            <NodeRenameContextMenuItem onSelect={() => { onClose(); requestNodeRename(context.id); }} />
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

function useDiveSection(dives: readonly Dive[], selectDive: (id: string) => void) {
  const t = useTranslation();
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [context, setContext] = useState<Context | null>(null);
  const [pendingRename, setPendingRename] = useState<string | null>(null);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const closeSettings = useCallback(() => setSettingsId(null), []);
  useEffect(() => {
    if (!pendingRename || !dives.some((dive) => dive.id === pendingRename)) return;
    requestNodeRename(rowId(pendingRename));
    setPendingRename(null);
  }, [dives, pendingRename]);
  const untitled = t('desktop.nodeList.dive.untitled');
  const failed = () => showAppRuntimeNotice(t('desktop.nodeList.addToDive.saveFailed'));
  return {
    collapsed, context, dives, setCollapsed, closeSettings,
    openSettings: setSettingsId,
    settingsDive: dives.find(dive => dive.id === settingsId),
    closeMenu: () => setContext(null),
    openMenu: (id: string, event: MouseEvent<HTMLButtonElement>, source?: DiveSourceSelection) => {
      event.preventDefault();
      event.stopPropagation();
      setContext({ id, left: event.clientX, top: event.clientY, ...(source ? { source } : {}) });
    },
    toggle: (id: string) => toggleCollapsed(id, setCollapsed),
    create: () => {
      const repository = getDiveRepository();
      if (!repository) return;
      void saveWorkspaceDive(() => repository.create(untitled)).then((dive) => {
        setCollapsed((current) => new Set([...current].filter((id) => id !== rootId)));
        selectDive(dive.id);
        setPendingRename(dive.id);
      }).catch(failed);
    },
    rename: async (id: string, title: string) => {
      const repository = getDiveRepository();
      if (!repository) return false;
      try {
        await saveWorkspaceDive(() => repository.rename(id.slice('dive:'.length), title.trim() || untitled));
        return true;
      } catch {
        failed();
        return false;
      }
    }
  };
}

type DiveSectionState = ReturnType<typeof useDiveSection>;

function renderDiveRows(props: {
  dive: Dive;
  nodesById: WorkspaceListNodesById;
  onSelectNode: (diveId: string, nodeId: string) => void;
  section: DiveSectionState;
  activeSource: DiveSourceSelection | null;
  activeDiveId: string | null;
  onSelectDive: (id: string) => void;
}) {
  const { dive, section } = props;
  const id = rowId(dive.id);
  const collapsed = section.collapsed.has(id);
  const active = props.activeDiveId === dive.id;
  const sources = dive.directSourceIds.flatMap(sourceId => {
    const source = props.nodesById[sourceId];
    return source?.kind === 'folder' ? [source] : [];
  });
  return [
      <NodeTreeRow key={id} depth={1} hasChildren={sources.length > 0} isActive={active} isCollapsed={collapsed}
        isSelected={active} label={dive.title} nodeId={id} rowSpacing={getNodeListRowSpacing()} showIcon={false}
        showLeafChevronPlaceholder={false} onContextMenu={section.openMenu} onRename={section.rename}
        onSelect={() => props.onSelectDive(dive.id)} onToggleCollapse={section.toggle} />,
      ...(!collapsed ? sources.map((source) => {
        const selected = props.activeSource?.diveId === dive.id && props.activeSource.nodeId === source.id;
        return (
          <NodeTreeRow key={`${id}:${source.id}`} depth={2} hasChildren={false} isActive={selected}
            isCollapsed={false} isSelected={selected} label={source.title}
            nodeId={`${id}:${source.id}`} showIcon={false} showLeafChevronPlaceholder={false}
            rowSpacing={getNodeListRowSpacing()} onSelect={() => props.onSelectNode(dive.id, source.id)}
            onContextMenu={(id, event) => section.openMenu(id, event, { diveId: dive.id, nodeId: source.id })}
            onToggleCollapse={() => undefined} />
        );
      }) : [])
  ];
}

export function WorkspaceDiveSection(props: {
  dives: readonly Dive[];
  activeDiveId: string | null;
  onSelectDive: (id: string) => void;
  nodesById: WorkspaceListNodesById;
  onSelectNode: (diveId: string, nodeId: string) => void;
  activeSource: DiveSourceSelection | null;
}) {
  const t = useTranslation();
  const section = useDiveSection(props.dives, props.onSelectDive);
  const titleKey = APP_SETTINGS_STORAGE_KEYS.workspaceDiveSectionTitle;
  const [customTitle, setCustomTitle] = useState(() => getWhitelistedLocalStorageItem(titleKey));
  const renameSection = (_id: string, name: string) => {
    setWhitelistedLocalStorageItem(titleKey, name);
    setCustomTitle(name);
    return true;
  };
  const available = Boolean(getDiveRepository());
  const collapsed = section.collapsed.has(rootId);
  const branchIds = section.dives
    .filter((dive) => dive.directSourceIds.some((id) => props.nodesById[id]?.kind === 'folder'))
    .map((dive) => rowId(dive.id));
  useFolderSectionControl(available, collapsed, branchIds, section.collapsed,
    (overview) => section.setCollapsed(new Set(overview ? branchIds : [])));
  if (!available) return null;
  const selected = props.activeDiveId === rootId;
  const title = customTitle || t('desktop.nodeList.dive.tree');
  return (
    <div className="mt-1 flex min-w-0 flex-col">
      <section aria-label={title} className="flex flex-col pt-1" role="tree">
        <FolderSectionRows rows={[
          <NodeTreeRow key={rootId} depth={0} hasChildren isActive={selected} isCollapsed={collapsed} isSelected={selected}
          label={title} nodeId={rootId} rowSpacing={getNodeListRowSpacing()} showIcon={false}
          showLeafChevronPlaceholder={false}
          onContextMenu={section.openMenu} onRename={renameSection} onSelect={() => props.onSelectDive(rootId)}
          onKeyDown={(id, event) => {
            if (event.key !== (collapsed ? 'ArrowRight' : 'ArrowLeft')) return;
            event.preventDefault();
            section.toggle(id);
          }}
          onToggleCollapse={section.toggle} />,
          ...(!collapsed ? section.dives.flatMap(dive => renderDiveRows({ ...props, dive, section })) : [])
        ]} />
        {section.context ? (
          <DiveContextMenu context={section.context}
            dive={section.dives.find(dive => rowId(dive.id) === section.context?.id)}
            onClose={section.closeMenu} onCreate={section.create} onSettings={section.openSettings} />
        ) : null}
        {section.settingsDive ? (
          <DiveSettingsDialog diveId={section.settingsDive.id} diveTitle={section.settingsDive.title}
            onClose={section.closeSettings} />
        ) : null}
      </section>
    </div>
  );
}
