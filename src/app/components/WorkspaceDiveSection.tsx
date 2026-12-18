import { useCallback, useEffect, useState, type MouseEvent } from 'react';

import { DIVE_SECTION_ROW_ID, type Dive } from '../../../lib/core/nodes/dive';
import { setFolderSectionOpen, useFolderSectionOpen } from '../../features/nodes/components/folderSectionOpenState';
import { FolderSectionRows, useFolderSectionControl } from '../../features/nodes/components/FolderSectionStack';
import { getNodeListRowSpacing } from '../../features/nodes/components/nodeListRowSpacingSettings';
import { NodeTreeRow } from '../../features/nodes/components/NodeTreeRow';
import { requestNodeRename } from '../../features/nodes/components/NodeTreeRowRename';
import type { WorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { getDiveRepository } from '../../shared/platform/desktop/diveRepository';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../shared/platform/storage';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import { DiveSettingsDialog } from './DiveSettingsDialog';
import type { DiveSourceSelection } from './useWorkspaceDiveRows';
import { DiveContextMenu, type DiveMenuContext } from './WorkspaceDiveContextMenu';
import { saveWorkspaceDive } from './workspaceDiveMutation';
import { toggleCollapsed } from './WorkspaceVirtualSectionRows';

const rootId = DIVE_SECTION_ROW_ID;
const rowId = (id: string) => `dive:${id}`;

function useDiveSection(dives: readonly Dive[], selectDive: (id: string) => void) {
  const t = useTranslation();
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [context, setContext] = useState<DiveMenuContext | null>(null);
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
      const create = getDiveRepository()?.create;
      if (!create) return;
      void saveWorkspaceDive(() => create(untitled)).then((dive) => {
        setFolderSectionOpen('dive', true);
        selectDive(dive.id);
        setPendingRename(dive.id);
      }).catch(failed);
    },
    rename: async (id: string, title: string) => {
      const rename = getDiveRepository()?.rename;
      if (!rename) return false;
      try {
        await saveWorkspaceDive(() => rename(id.slice('dive:'.length), title.trim() || untitled));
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
  const repository = getDiveRepository();
  const sources = dive.directSourceIds.flatMap(sourceId => {
    const source = props.nodesById[sourceId];
    return source?.kind === 'folder' ? [source] : [];
  });
  return [
      <NodeTreeRow key={id} depth={1} hasChildren={sources.length > 0} isActive={active} isCollapsed={collapsed}
        isSelected={active} label={dive.title} nodeId={id} rowSpacing={getNodeListRowSpacing()} showIcon={false}
        showLeafChevronPlaceholder={false} onContextMenu={section.openMenu}
        {...(repository?.rename ? { onRename: section.rename } : {})}
        onSelect={() => props.onSelectDive(dive.id)} onToggleCollapse={section.toggle} />,
      ...(!collapsed ? sources.map((source) => {
        const selected = props.activeSource?.diveId === dive.id && props.activeSource.nodeId === source.id;
        return (
          <NodeTreeRow key={`${id}:${source.id}`} depth={2} hasChildren={false} isActive={selected}
            isCollapsed={false} isSelected={selected} label={source.title}
            nodeId={`${id}:${source.id}`} showIcon={false} showLeafChevronPlaceholder={false}
            rowSpacing={getNodeListRowSpacing()} onSelect={() => props.onSelectNode(dive.id, source.id)}
            {...(repository?.remove ? { onContextMenu: (id: string, event: MouseEvent<HTMLButtonElement>) =>
              section.openMenu(id, event, { diveId: dive.id, nodeId: source.id }) } : {})}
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
  const [isOpen, toggleOpen] = useFolderSectionOpen('dive');
  const branchIds = section.dives
    .filter((dive) => dive.directSourceIds.some((id) => props.nodesById[id]?.kind === 'folder'))
    .map((dive) => rowId(dive.id));
  useFolderSectionControl(available && isOpen, branchIds, section.collapsed,
    (overview) => section.setCollapsed(new Set(overview ? branchIds : [])));
  if (!available) return null;
  const selected = props.activeDiveId === rootId;
  const title = customTitle || t('desktop.nodeList.dive.tree');
  return (
    <div className="mt-1 flex min-w-0 flex-col">
      <section aria-label={title} className="flex flex-col pt-1" role="tree">
        <FolderSectionRows rows={[
          <NodeTreeRow key={rootId} depth={0} hasChildren isActive={selected} isCollapsed={!isOpen} isSelected={selected}
          label={title} nodeId={rootId} rowSpacing={getNodeListRowSpacing()} showIcon={false}
          showLeafChevronPlaceholder={false}
          onContextMenu={section.openMenu} onRename={renameSection} onSelect={() => props.onSelectDive(rootId)}
          onKeyDown={(_id, event) => {
            if (event.key !== (isOpen ? 'ArrowLeft' : 'ArrowRight')) return;
            event.preventDefault();
            toggleOpen();
          }}
          onToggleCollapse={toggleOpen} />,
          ...(isOpen ? section.dives.flatMap(dive => renderDiveRows({ ...props, dive, section })) : [])
        ]} />
        {section.context ? (
          <DiveContextMenu context={section.context}
            dive={section.dives.find(dive => rowId(dive.id) === section.context?.id)}
            onClose={section.closeMenu} onCreate={section.create} onSettings={section.openSettings} />
        ) : null}
        {section.settingsDive ? (
          <DiveSettingsDialog diveId={section.settingsDive.id} onClose={section.closeSettings} />
        ) : null}
      </section>
    </div>
  );
}
