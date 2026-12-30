import type { ReactNode } from 'react';

import { recordComponentRender } from '../../shared/platform/performanceDiagnosticsProbe';

import { MouseGestureWindowSurface } from './MouseGestureWindowSurface';
import { useStructureViewOpen } from './structure-view/structureViewStore';
import {
  selectWorkspaceBottomReviewToolbarProps,
  WorkspaceBottomReviewToolbar
} from './WorkspaceBottomReviewToolbar';
import { WorkspaceGridContent, type WorkspaceGridContentSource } from './WorkspaceGridContent';
import { WorkspaceGridDividerOverlay } from './WorkspaceGridDividerOverlay';
import type { WorkspaceLayoutProps } from './workspaceLayoutGroupedProps';
import {
  selectWorkspaceLeftRailProps,
  WorkspaceLeftRail
} from './WorkspaceLeftRail';
import type { WorkspaceRightPanelId } from './WorkspaceTopToolbar';

export type WorkspaceLayoutGridSource = WorkspaceLayoutProps;

export function WorkspaceLayoutGrid({
  activeRightPanelId,
  documentNodeId,
  onEnterImmersiveEdit,
  onShouldSuppressSelectionRestore,
  onSelectNode,
  isImmersiveEditing,
  props
}: {
  activeRightPanelId: WorkspaceRightPanelId;
  documentNodeId: string | null;
  onEnterImmersiveEdit: () => void;
  onShouldSuppressSelectionRestore: () => boolean;
  onSelectNode: WorkspaceGridContentSource['navigation']['onSelectNode'];
  isImmersiveEditing: boolean;
  props: WorkspaceLayoutGridSource;
}) {
  recordComponentRender('workspaceGrid');
  const isStructureViewOpen = useStructureViewOpen();
  const fillsWindow = props.layoutChrome.isImmersiveMode || isStructureViewOpen;
  const gridTemplateColumns = fillsWindow
    ? 'minmax(0, 1fr)'
    : 'var(--workspace-rail-width) minmax(0, 1fr)';

  return (
    <WorkspaceLayoutGridShell gridTemplateColumns={gridTemplateColumns}>
      {fillsWindow ? null : renderWorkspaceGridDividerOverlay(props)}
      {fillsWindow ? null : (
        <WorkspaceLeftRail
          {...selectWorkspaceLeftRailProps({
            props,
            showStudyDock: !props.review.isStudyMode
          })}
        />
      )}
      <WorkspaceGridContent
        activeRightPanelId={activeRightPanelId}
        documentNodeId={documentNodeId}
        isImmersiveEditing={isImmersiveEditing}
        onEnterImmersiveEdit={onEnterImmersiveEdit}
        onShouldSuppressSelectionRestore={onShouldSuppressSelectionRestore}
        onSelectNode={onSelectNode}
        props={props}
      />
      {isStructureViewOpen ? null : <WorkspaceBottomReviewToolbar {...selectWorkspaceBottomReviewToolbarProps(props)} />}
    </WorkspaceLayoutGridShell>
  );
}

function WorkspaceLayoutGridShell({
  children,
  gridTemplateColumns
}: {
  children: ReactNode;
  gridTemplateColumns: string;
}) {
  return (
    <MouseGestureWindowSurface
      className="relative grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden"
      style={{ gridTemplateColumns }}
    >
      {children}
    </MouseGestureWindowSurface>
  );
}

function renderWorkspaceGridDividerOverlay(
  props: Pick<WorkspaceLayoutProps, 'layoutChrome'>
) {
  return (
    <WorkspaceGridDividerOverlay
      isListCollapsed={props.layoutChrome.isListCollapsed || Boolean(props.layoutChrome.compactSidebars?.leftFloating)}
      isRightSidebarCollapsed={props.layoutChrome.isRightSidebarCollapsed || Boolean(props.layoutChrome.compactSidebars?.rightFloating)}
    />
  );
}
