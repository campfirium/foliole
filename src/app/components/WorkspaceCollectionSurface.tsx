import type { CSSProperties, ReactNode } from 'react';

import { PanelScaleSurface } from '../../shared/ui';
import { DUAL_LIST_WIDTH_DEFAULT, type DualListWidthPreference, useDualListResizer } from '../hooks/useDualListResizer';

import { WorkspaceDualListSplitter } from './WorkspaceDualListSplitter';
import { useWorkspaceFolderWidthCssVar } from './workspaceFolderWidthCssVar';

export function WorkspaceCollectionSurface({
  contentColumn,
  folderColumn,
  widthPreference
}: {
  contentColumn: ReactNode;
  folderColumn: ReactNode;
  /** Where the folder column's width is kept; the library's own by default. */
  widthPreference?: DualListWidthPreference;
}) {
  const folderListResize = useDualListResizer(DUAL_LIST_WIDTH_DEFAULT, widthPreference);
  useWorkspaceFolderWidthCssVar(folderListResize.width);

  return (
    <div
      className="flex min-h-0 flex-1 overflow-hidden"
      style={{ '--workspace-folder-column-width': `${folderListResize.width}px` } as CSSProperties}
    >
      <div
        className="workspace-region-main-folder flex min-h-0 min-w-0 overflow-hidden"
        style={{ flex: '0 0 min(var(--workspace-effective-folder-width, var(--workspace-folder-column-width)), 100%)' }}
      >
        <PanelScaleSurface label="Folder navigation" panelId="folder-navigation">
          {folderColumn}
        </PanelScaleSurface>
      </div>
      <WorkspaceDualListSplitter
        isResizing={folderListResize.isResizing}
        onKeyDown={folderListResize.handleKeyDown}
        onPointerDown={folderListResize.handlePointerDown}
        width={folderListResize.width}
      />
      <div className="workspace-region-main-topic flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <PanelScaleSurface label="Topic navigation" panelId="topic-navigation">
          {contentColumn}
        </PanelScaleSurface>
      </div>
    </div>
  );
}
