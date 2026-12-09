import { useContext, type CSSProperties } from 'react';

import { AppearanceSettingsContext } from '../../features/settings/context/appearanceSettingsContext';
import {
  getWorkspaceSurfaceAssignments,
  getWorkspaceSurfacePalette
} from '../../features/settings/model/appearanceSettings';

type WorkspaceSurfaceRow = 'titlebar' | 'main' | 'footer';
type WorkspaceSurfaceOverlayRow = Exclude<WorkspaceSurfaceRow, 'main'>;

const WORKSPACE_SURFACE_ROW_TEMPLATE = [
  'var(--workspace-rail-width)',
  'var(--workspace-list-folder-current-width, var(--workspace-folder-column-width))',
  'minmax(0, max(0px, calc(var(--workspace-list-current-width, 300px) - var(--workspace-list-folder-current-width, var(--workspace-folder-column-width)))))',
  'minmax(0, 1fr)',
  'minmax(0, var(--workspace-right-sidebar-current-width, 320px))'
].join(' ');

const TITLEBAR_SURFACE_ROW_TEMPLATE = [
  'var(--workspace-rail-width)',
  'var(--workspace-titlebar-folder-column-width, var(--workspace-folder-column-width))',
  'minmax(0, max(0px, calc(var(--workspace-titlebar-list-current-width, var(--workspace-list-current-width, 300px)) - var(--workspace-titlebar-folder-column-width, var(--workspace-folder-column-width)))))',
  'minmax(0, 1fr)',
  'minmax(0, var(--workspace-titlebar-sidebar-current-width, var(--workspace-right-sidebar-current-width, 320px)))'
].join(' ');

const WORKSPACE_SURFACE_COLUMNS = ['rail', 'folder', 'topic', 'document', 'sidebar'] as const;
const SURFACE_COLUMN_ROLES = { rail: 'frame', folder: 'nav', topic: 'list', document: 'content', sidebar: 'sidebar' } as const;
const SURFACE_ROW_ROLE_SUFFIXES = { titlebar: '-top', main: '', footer: '-bottom' } as const;
export const WORKSPACE_RAIL_DIVIDER_LEFT = 'var(--workspace-rail-width)';
export const WORKSPACE_LIST_DIVIDER_LEFT =
  'calc(var(--workspace-rail-width) + var(--workspace-list-current-width, 300px) + (var(--workspace-list-splitter-width, 1px) / 2))';
export const WORKSPACE_CURRENT_FOLDER_TOPIC_DIVIDER_LEFT =
  'calc(var(--workspace-rail-width) + var(--workspace-list-folder-current-width, var(--workspace-folder-column-width)))';
const WORKSPACE_TITLEBAR_FOLDER_TOPIC_DIVIDER_LEFT =
  'calc(var(--workspace-rail-width) + var(--workspace-titlebar-folder-column-width, var(--workspace-list-folder-current-width, var(--workspace-folder-column-width))))';
export const WORKSPACE_RIGHT_SIDEBAR_DIVIDER_LEFT =
  'calc(100% - var(--workspace-right-sidebar-current-width, 320px) - (var(--workspace-right-sidebar-splitter-width, 1px) / 2))';

function getSurfaceRole(row: WorkspaceSurfaceRow, column: (typeof WORKSPACE_SURFACE_COLUMNS)[number]) {
  return `--role-${SURFACE_COLUMN_ROLES[column]}${SURFACE_ROW_ROLE_SUFFIXES[row]}`;
}

function getSurfaceColor(row: WorkspaceSurfaceRow, column: (typeof WORKSPACE_SURFACE_COLUMNS)[number]) {
  return `var(${getSurfaceRole(row, column)}-bg)`;
}

export function getWorkspaceSurfaceDividerColor(
  row: WorkspaceSurfaceRow,
  column: (typeof WORKSPACE_SURFACE_COLUMNS)[number]
) {
  const surface = getSurfaceColor(row, column);
  const mixTarget = `var(${getSurfaceRole(row, column)}-line-mix, var(--role-line-mix))`;
  return `color-mix(in oklab, ${surface} var(--role-line-subtle-weight), ${mixTarget})`;
}

export function WorkspaceSurfaceRowOverlay({ row }: { row: WorkspaceSurfaceOverlayRow }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 grid overflow-hidden"
      style={{
        gridTemplateColumns: row === 'titlebar'
          ? TITLEBAR_SURFACE_ROW_TEMPLATE
          : WORKSPACE_SURFACE_ROW_TEMPLATE
      }}
    >
      {WORKSPACE_SURFACE_COLUMNS.map((column) => (
        <div
          data-workspace-surface-column={column}
          key={`${row}-${column}`}
          style={{
            backgroundColor: getSurfaceColor(row, column),
            ...(row === 'footer' ? {
              '--workspace-footer-top-line': getWorkspaceSurfaceDividerColor(row, column)
            } : {})
          } as CSSProperties}
        />
      ))}
    </div>
  );
}

function WorkspaceSurfaceRowDivider({
  className,
  column,
  left,
  row
}: {
  className?: string;
  column: (typeof WORKSPACE_SURFACE_COLUMNS)[number];
  left: string;
  row: WorkspaceSurfaceOverlayRow;
}) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-y-0 z-local-overlay w-px -translate-x-1/2 ${className ?? ''}`}
      data-workspace-surface-divider={column}
      style={{ backgroundColor: getWorkspaceSurfaceDividerColor(row, column), left, opacity: 'var(--role-column-line-opacity)' }}
    />
  );
}

function useHasFolderTopicDivider(row: WorkspaceSurfaceRow) {
  const appearance = useContext(AppearanceSettingsContext);
  const workspaceSurfaceAssignments =
    appearance?.activeWorkspaceSurfaceAssignments ?? appearance?.workspaceSurfaceAssignments ?? getWorkspaceSurfaceAssignments();
  const workspaceSurfacePalette =
    appearance?.activeWorkspaceSurfacePalette ?? appearance?.workspaceSurfacePalette ?? getWorkspaceSurfacePalette();
  const folderIndex = workspaceSurfaceAssignments[`${row}-folder`];
  const topicIndex = workspaceSurfaceAssignments[`${row}-topic`];
  const folderColor = workspaceSurfacePalette[folderIndex] ?? workspaceSurfacePalette[0];
  const topicColor = workspaceSurfacePalette[topicIndex] ?? workspaceSurfacePalette[0];
  return folderColor !== topicColor;
}

export function WorkspaceTitlebarDividers({
  isListCollapsed,
  isRightSidebarCollapsed,
  isListFloating,
  isRightSidebarFloating
}: {
  isListFloating?: boolean;
  isRightSidebarFloating?: boolean;
  isListCollapsed: boolean;
  isRightSidebarCollapsed: boolean;
}) {
  const hasFolderTopicDivider = useHasFolderTopicDivider('titlebar');

  return (
    <>
      <WorkspaceSurfaceRowDivider
        column="rail"
        left={WORKSPACE_RAIL_DIVIDER_LEFT}
        row="titlebar"
      />
      {isListCollapsed || !hasFolderTopicDivider ? null : (
        <WorkspaceSurfaceRowDivider
          className="max-[1080px]:hidden"
          column="folder"
          left={WORKSPACE_TITLEBAR_FOLDER_TOPIC_DIVIDER_LEFT}
          row="titlebar"
        />
      )}
      {isListCollapsed ? null : (
        <WorkspaceSurfaceRowDivider
          className="max-[1080px]:hidden"
          column="topic"
          left={isListFloating
            ? 'calc(var(--workspace-rail-width) + var(--workspace-titlebar-list-current-width, 300px))'
            : WORKSPACE_LIST_DIVIDER_LEFT}
          row="titlebar"
        />
      )}
      {isRightSidebarCollapsed ? null : (
        <WorkspaceSurfaceRowDivider
          className="max-[1279px]:hidden"
          column="sidebar"
          left={isRightSidebarFloating
            ? 'calc(100% - var(--workspace-titlebar-sidebar-current-width, var(--workspace-right-sidebar-current-width, 320px)))'
            : WORKSPACE_RIGHT_SIDEBAR_DIVIDER_LEFT}
          row="titlebar"
        />
      )}
    </>
  );
}

export function WorkspaceFooterRowDividers({
  isListCollapsed,
  isListFloating,
  isRightSidebarDocked
}: {
  isListCollapsed: boolean;
  isListFloating?: boolean;
  isRightSidebarDocked?: boolean;
}) {
  const hasFolderTopicDivider = useHasFolderTopicDivider('footer');
  return (
    <>
      <WorkspaceSurfaceRowDivider column="rail" left={WORKSPACE_RAIL_DIVIDER_LEFT} row="footer" />
      {!isListCollapsed && hasFolderTopicDivider ? (
        <WorkspaceSurfaceRowDivider
          className="max-[1080px]:hidden"
          column="folder"
          left={WORKSPACE_CURRENT_FOLDER_TOPIC_DIVIDER_LEFT}
          row="footer"
        />
      ) : null}
      {isListCollapsed || isListFloating ? null : (
        <WorkspaceSurfaceRowDivider
          className="max-[1080px]:hidden"
          column="topic"
          left={WORKSPACE_LIST_DIVIDER_LEFT}
          row="footer"
        />
      )}
      {isRightSidebarDocked ? (
        <WorkspaceSurfaceRowDivider
          className="max-[1279px]:hidden"
          column="sidebar"
          left={WORKSPACE_RIGHT_SIDEBAR_DIVIDER_LEFT}
          row="footer"
        />
      ) : null}
    </>
  );
}
