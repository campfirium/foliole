import type { ReactElement } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import type { WorkspaceLayoutProps } from '../workspaceLayoutGroupedProps';
import { WorkspaceRightSidebar, type WorkspaceRightSidebarProps } from '../WorkspaceRightSidebar';
import { WorkspaceSidebarFocusBoundary } from '../WorkspaceSidebarFocusBoundary';

import { StructureBoard } from './StructureBoard';
import { StructureDivider } from './StructureDivider';
import { StructureReplaceDialog } from './StructureReplaceDialog';
import { StructureViewBar } from './StructureViewBar';
import { getStructureGridColumns, readStructureDividerEdge, type StructureViewLayout } from './structureViewLayout';
import { useStructureLayout, useStructureViewStore } from './structureViewStore';

export interface StructureViewColumnSource {
  connection: EditorAdapterConnection;
  layout: StructureViewLayout;
  nodeId: string;
  title: string;
  windowWidth: number;
}

export function useStructureViewColumns(props: WorkspaceLayoutProps): StructureViewColumnSource | null {
  const nodeId = useStructureViewStore(state => state.nodeId);
  const windowWidth = useStructureViewStore(state => state.windowWidth);
  const layout = useStructureLayout();
  if (nodeId === null) return null;
  return {
    connection: props.document.editorAdapterRef, layout, nodeId,
    title: props.nodeList.nodesById[nodeId]?.title ?? '', windowWidth
  };
}

export function getStructureGridAttributes(source: StructureViewColumnSource) {
  return {
    'data-structure-text': source.layout.text,
    'data-structure-view': true,
    style: { gridTemplateColumns: getStructureGridColumns(source.layout), gridTemplateRows: '40px minmax(0, 1fr)' }
  };
}

function StructureDividers({ layout, windowWidth }: Pick<StructureViewColumnSource, 'layout' | 'windowWidth'>) {
  const t = useTranslation();
  return (
    <>
      <StructureDivider divider="board" edge={readStructureDividerEdge(layout, 'board', windowWidth)} label={t('desktop.structureView.resizeStructure')} windowWidth={windowWidth} />
      {layout.text ? <StructureDivider divider="aide" edge={readStructureDividerEdge(layout, 'aide', windowWidth)} label={t('desktop.structureView.resizeAide')} windowWidth={windowWidth} /> : null}
    </>
  );
}

/** The document and Aide keep the keys and element types of the regular layout, so neither starts over when the view opens. */
export function renderStructureViewColumns(source: StructureViewColumnSource, args: {
  documentColumn: ReactElement;
  listColumns: ReactElement[];
  rightSidebarProps: WorkspaceRightSidebarProps;
}) {
  const { layout } = source;
  return [
    ...args.listColumns,
    <div className="structure-pane" key="structure-board">
      <StructureBoard connection={source.connection} />
    </div>,
    <StructureViewBar connection={source.connection} key="structure-bar" title={source.title} />,
    args.documentColumn,
    <WorkspaceSidebarFocusBoundary
      className="structure-aide"
      key="right-sidebar"
      side="right"
      style={layout.aide ? undefined : { display: 'none' }}
      unavailable={!layout.aide}
    >
      {null}
      <WorkspaceRightSidebar {...args.rightSidebarProps} activePanelId="assistant" isPanelContentVisible={layout.aide} />
    </WorkspaceSidebarFocusBoundary>,
    <StructureReplaceDialog connection={source.connection} key="structure-replace" />,
    <StructureDividers key="structure-dividers" layout={layout} windowWidth={source.windowWidth} />
  ];
}
