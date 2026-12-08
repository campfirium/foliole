import type { ReactNode } from 'react';

import { recordComponentRender } from '../../shared/platform/performanceDiagnosticsProbe';

import { FeedView } from './feed/FeedView';
import { useFeedViewOpen } from './feed/feedViewStore';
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
  const isFeedViewOpen = useFeedViewOpen();
  const gridTemplateColumns = props.layoutChrome.isImmersiveMode
    ? 'minmax(0, 1fr)'
    : 'var(--workspace-rail-width) minmax(0, 1fr)';

  return (
    <WorkspaceLayoutGridShell gridTemplateColumns={gridTemplateColumns}>
      {renderWorkspaceGridDividerOverlay(props)}
      {props.layoutChrome.isImmersiveMode ? null : (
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
      {isFeedViewOpen && !props.layoutChrome.isImmersiveMode ? (
        // Covers the workspace without unmounting it, so the open Topic and its editor survive.
        // Absolute, so it spans the workspace's grid area without taking a cell from auto-placement.
        <div className="absolute inset-0 z-10 col-start-2 row-start-1 min-h-0 min-w-0 overflow-hidden">
          <FeedView onOpenNode={(nodeId) => onSelectNode(nodeId)} />
        </div>
      ) : null}
      <WorkspaceBottomReviewToolbar {...selectWorkspaceBottomReviewToolbarProps(props)} />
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
    <div
      className="relative grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden"
      style={{ gridTemplateColumns }}
    >
      {children}
    </div>
  );
}

function renderWorkspaceGridDividerOverlay(
  props: Pick<WorkspaceLayoutProps, 'layoutChrome'>
) {
  if (props.layoutChrome.isImmersiveMode) {
    return null;
  }
  return (
    <WorkspaceGridDividerOverlay
      isListCollapsed={props.layoutChrome.isListCollapsed || Boolean(props.layoutChrome.compactSidebars?.leftFloating)}
      isRightSidebarCollapsed={props.layoutChrome.isRightSidebarCollapsed || Boolean(props.layoutChrome.compactSidebars?.rightFloating)}
    />
  );
}
