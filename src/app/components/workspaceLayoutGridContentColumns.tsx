import type { StudySessionCompleteSummaryProps } from '../../features/review/components/StudySessionCompleteSummary';
import type { CompactWorkspaceSidebars } from '../hooks/useCompactWorkspaceSidebars';

import { ImmersiveAideFocus } from './ImmersiveAideFocus';
import { renderStructureViewColumns, type StructureViewColumnSource } from './structure-view/structureViewColumns';
import { WorkspaceCompactRightPanelActions, WorkspaceCompactSidebarBackdrop } from './WorkspaceCompactSidebarControls';
import type { WorkspaceDocumentSurfaceProps } from './workspaceDocumentSurfaceProps';
import {
  WorkspaceDocumentArea,
  WorkspaceListArea,
  type WorkspaceListAreaProps
} from './WorkspaceLayoutGridSections';
import { WorkspaceListSplitter, type WorkspaceListSplitterProps } from './WorkspaceListSplitter';
import { WorkspaceRightSidebar, type WorkspaceRightSidebarProps } from './WorkspaceRightSidebar';
import {
  WorkspaceRightSidebarSplitter,
  type WorkspaceRightSidebarSplitterProps
} from './WorkspaceRightSidebarSplitter';
import { WorkspaceSidebarFocusBoundary } from './WorkspaceSidebarFocusBoundary';

export interface WorkspaceGridColumnProps {
  documentSurfaceProps: WorkspaceDocumentSurfaceProps;
  showFeedDocumentOutline?: boolean;
  studySessionCompleteSummaryProps: StudySessionCompleteSummaryProps | null;
  isImmersiveAideOpen?: boolean;
  isImmersiveMode: boolean;
  isListCollapsed: boolean;
  isRightSidebarCollapsed: boolean;
  compactSidebars?: CompactWorkspaceSidebars | undefined;
  listAreaProps: WorkspaceListAreaProps;
  listSplitterProps: WorkspaceListSplitterProps;
  rightSidebarProps: WorkspaceRightSidebarProps;
  rightSidebarSplitterProps: WorkspaceRightSidebarSplitterProps;
  structureView?: StructureViewColumnSource | null;
}

function renderDocumentColumn(
  args: Pick<WorkspaceGridColumnProps, 'documentSurfaceProps' | 'showFeedDocumentOutline' | 'studySessionCompleteSummaryProps'>
) {
  return (
    <WorkspaceDocumentArea
      key="document"
      documentSurfaceProps={args.documentSurfaceProps}
      {...(args.showFeedDocumentOutline === undefined ? {} : { showFeedDocumentOutline: args.showFeedDocumentOutline })}
      studySessionCompleteSummaryProps={args.studySessionCompleteSummaryProps}
    />
  );
}

function renderListColumns(
  args: Pick<WorkspaceGridColumnProps, 'isImmersiveMode' | 'isListCollapsed' | 'listAreaProps' | 'listSplitterProps' | 'compactSidebars'>
) {
  const listUnavailable = args.isImmersiveMode || args.isListCollapsed;
  const floating = args.compactSidebars?.leftFloating;
  return [
    <WorkspaceSidebarFocusBoundary
      side="left" unavailable={listUnavailable}
      data-workspace-side-column={args.isImmersiveMode ? undefined : 'list'}
      data-pdf-sidebar-overlay={!args.isImmersiveMode && args.compactSidebars?.hoverEnabled && args.compactSidebars.leftFloating || undefined}
      aria-hidden={listUnavailable}
      hidden={args.isImmersiveMode || (args.compactSidebars?.leftFloating && !args.compactSidebars.hoverEnabled && args.isListCollapsed)}
      style={args.isImmersiveMode ? { display: 'none' } : undefined}
      className={args.compactSidebars?.leftFloating
        ? 'workspace-floating-sidebar workspace-floating-sidebar-left flex min-w-0 flex-col overflow-hidden'
        : 'col-start-1 row-start-1 flex min-w-0 flex-col overflow-hidden max-[1080px]:hidden'}
      key="list"
    >
      <WorkspaceListArea {...args.listAreaProps} />
      {args.compactSidebars?.tiered && floating && !listUnavailable && (
        <WorkspaceListSplitter {...args.listSplitterProps} floating />
      )}
    </WorkspaceSidebarFocusBoundary>,
    ...(args.isImmersiveMode ? [] : [
      <WorkspaceSidebarFocusBoundary
        side="left"
        unavailable={args.isListCollapsed || Boolean(args.compactSidebars?.leftFloating)}
        aria-hidden={args.isListCollapsed || floating}
        data-workspace-tier-splitter="left"
        className="col-start-2 row-start-1 flex min-w-0 overflow-visible max-[1080px]:hidden"
        key="list-splitter"
      >
        <WorkspaceListSplitter {...args.listSplitterProps} />
      </WorkspaceSidebarFocusBoundary>
    ])
  ];
}

function renderRightSidebarColumns(
  args: Pick<
    WorkspaceGridColumnProps,
    'isImmersiveAideOpen' | 'isImmersiveMode' | 'isRightSidebarCollapsed' | 'rightSidebarProps' | 'rightSidebarSplitterProps' | 'compactSidebars'
  >
) {
  if (args.isImmersiveMode && args.isImmersiveAideOpen) return [renderImmersiveAideColumn(args)];
  const floating = args.compactSidebars?.rightFloating;
  return [
    <WorkspaceSidebarFocusBoundary
      side="right" unavailable={args.isImmersiveMode || args.isRightSidebarCollapsed || Boolean(args.compactSidebars?.rightFloating)}
      aria-hidden={args.isRightSidebarCollapsed || floating}
      data-workspace-tier-splitter="right"
      className="col-start-4 row-start-1 hidden min-w-0 overflow-visible xl:flex"
      key="right-sidebar-splitter"
      style={args.isImmersiveMode ? { display: 'none' } : undefined}
    >
      <WorkspaceRightSidebarSplitter {...args.rightSidebarSplitterProps} />
    </WorkspaceSidebarFocusBoundary>,
    <WorkspaceSidebarFocusBoundary
      side="right" unavailable={args.isImmersiveMode || args.isRightSidebarCollapsed}
      data-workspace-side-column="right"
      data-pdf-sidebar-overlay={args.compactSidebars?.hoverEnabled && args.compactSidebars.rightFloating || undefined}
      aria-hidden={args.isRightSidebarCollapsed}
      hidden={args.isImmersiveMode || (args.compactSidebars?.rightFloating && !args.compactSidebars.hoverEnabled && args.isRightSidebarCollapsed)}
      style={args.isImmersiveMode ? { display: 'none' } : undefined}
      className={args.compactSidebars?.rightFloating
        ? 'workspace-floating-sidebar workspace-floating-sidebar-right flex min-w-0 flex-col overflow-hidden'
        : 'col-start-5 row-start-1 hidden min-w-0 flex-col overflow-hidden xl:flex'}
      key="right-sidebar"
    >
      {args.compactSidebars?.rightFloating
        ? <WorkspaceCompactRightPanelActions activePanelId={args.rightSidebarProps.activePanelId}
            hideOnWideWindow={args.compactSidebars.hoverEnabled} />
        : null}
      <WorkspaceRightSidebar {...args.rightSidebarProps}
        isPanelContentVisible={!args.isImmersiveMode && !(args.isRightSidebarCollapsed && (
          args.rightSidebarProps.activePanelId === 'assistant' || args.rightSidebarProps.activePanelId === 'performance'
          || args.rightSidebarProps.activePanelId === 'review-queue'
        ))} />
      {args.compactSidebars?.tiered && floating && !args.isImmersiveMode && !args.isRightSidebarCollapsed && (
        <WorkspaceRightSidebarSplitter {...args.rightSidebarSplitterProps} floating />
      )}
    </WorkspaceSidebarFocusBoundary>
  ];
}

// Same key and element types as the regular right sidebar, so the Aide conversation stays mounted
// when reading mode opens it beside the text.
// It shares the regular sidebar's width and splitter, which sits on its own edge so the reading
// outline's hover zone at the text's edge never takes the drag.
function renderImmersiveAideColumn(args: Pick<WorkspaceGridColumnProps, 'rightSidebarProps' | 'rightSidebarSplitterProps'>) {
  return (
    <WorkspaceSidebarFocusBoundary
      side="right" unavailable={false}
      data-immersive-aide="true"
      className="relative col-start-2 row-start-1 flex min-w-0 flex-col overflow-hidden"
      key="right-sidebar"
    >
      {null}
      <WorkspaceRightSidebar {...args.rightSidebarProps} activePanelId="assistant" isPanelContentVisible />
      <ImmersiveAideFocus />
      <div className="absolute inset-y-0 left-0 z-surface-overlay flex" data-immersive-aide-splitter="true">
        <WorkspaceRightSidebarSplitter {...args.rightSidebarSplitterProps} isCollapsed={false} />
      </div>
    </WorkspaceSidebarFocusBoundary>
  );
}

export function renderWorkspaceGridColumns(args: WorkspaceGridColumnProps) {
  if (args.structureView) {
    return renderStructureViewColumns(args.structureView, {
      documentColumn: renderDocumentColumn(args),
      listColumns: renderListColumns({ ...args, isImmersiveMode: true }),
      rightSidebarProps: args.rightSidebarProps
    });
  }
  return [
    ...(args.compactSidebars && !args.isImmersiveMode
      ? [<WorkspaceCompactSidebarBackdrop key="sidebar-backdrop" sidebars={args.compactSidebars} />]
      : []),
    ...renderListColumns(args),
    renderDocumentColumn(args),
    ...renderRightSidebarColumns(args)
  ];
}
