import { FileClock, HardDrive, LoaderCircle } from 'lucide-react';
import type { MouseEvent as ReactMouseEvent } from 'react';

import { getNodeListRowSpacing } from '../../features/nodes/components/nodeListRowSpacingSettings';
import { NodeTreeRow } from '../../features/nodes/components/NodeTreeRow';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { useRuntimeExternalFolderScans } from '../../shared/platform/external/externalFolderScanRepository';
import { AppTooltip, AppTooltipContent, AppTooltipTrigger } from '../../shared/ui/Tooltip';

import {
  openExternalFolderContextMenu,
  openExternalSetupContextMenu,
  type ExternalFolderContextMenuState
} from './ExternalFolderContextMenu';
import type { ExternalLibrarySelection } from './externalLibraryBrowseModel';
import type { useExternalFolderDrag } from './ExternalLibrarySectionDrag';
import {
  createExternalRowKeyDown,
  handleExternalRowKeyDown,
  openRowSelection,
  type ExternalTreeRowRecord
} from './ExternalLibrarySectionModel';

export function ExternalLibraryRow(props: {
  collapsedIds: Set<string>;
  drag: ReturnType<typeof useExternalFolderDrag>;
  folderId: string | null;
  isSample: boolean;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  onRowKeyDown: ReturnType<typeof createExternalRowKeyDown>;
  onToggleCollapse: (nodeId: string) => void;
  row: ExternalTreeRowRecord;
  rows: ExternalTreeRowRecord[];
  rowSpacing: ReturnType<typeof getNodeListRowSpacing>;
  setContextMenu: (menu: ExternalFolderContextMenuState) => void;
  onOpenedContextMenu: ((event: ReactMouseEvent<HTMLButtonElement>) => void) | undefined;
}) {
  const t = useTranslation();
  const scans = useRuntimeExternalFolderScans();
  const scan = props.row.selection.kind === 'folder' ? scans.get(props.row.selection.folderId) : undefined;
  return (
    <NodeTreeRow
      depth={props.row.depth}
      hasChildren={props.row.hasChildren}
      isActive={props.row.isSelected}
      isCollapsed={props.collapsedIds.has(props.row.id)}
      isDragDisabled={props.row.secondaryIconKind !== 'external-folder'}
      isDropTarget={props.drag.state?.targetId === props.row.id}
      isSelected={props.row.isSelected}
      descendantCount={scan ? 0 : props.row.documentCount ?? 0}
      label={props.row.label}
      nodeId={props.row.id}
      dragDisabledLabel={null}
      dropIntent={props.drag.state?.targetId === props.row.id ? props.drag.state.dropIntent : null}
      rowSpacing={props.rowSpacing}
      secondaryLabel={props.row.secondaryLabel}
      showIcon={false}
      showLeafChevronPlaceholder={false}
      trailingLabelContent={scan
        ? renderScanMarker(t('desktop.externalLibrary.scanProgress', { count: scan.completed }))
        : renderExternalTrailingLabelContent(props.row, t('desktop.externalLibrary.folderIcon'))}
      {...(props.row.labelTooltipText !== undefined ? { labelTooltipText: props.row.labelTooltipText } : {})}
      {...(props.onOpenedContextMenu ? {
        onContextMenu: (_nodeId: string, event: ReactMouseEvent<HTMLButtonElement>) => props.onOpenedContextMenu?.(event)
      } : props.folderId ? {
        onContextMenu: (_nodeId, event) => openExternalFolderContextMenu(event, props.folderId ?? '', props.setContextMenu)
      } : props.isSample ? {
        onContextMenu: (_nodeId, event) => openExternalSetupContextMenu(event, props.setContextMenu)
      } : {})}
      onDragEnd={props.drag.onDragEnd}
      onDragOver={props.drag.onDragOver}
      onDragStart={props.drag.onDragStart}
      onDrop={props.drag.onDrop}
      onKeyDown={(nodeId, event) => handleExternalRowKeyDown(nodeId, event, props.onRowKeyDown)}
      onSelect={(nodeId) => openRowSelection(nodeId, props.rows, props.onOpenExternalSelection)}
      onToggleCollapse={props.onToggleCollapse}
    />
  );
}

function renderScanMarker(label: string) {
  return (
    <AppTooltip>
      <AppTooltipTrigger asChild>
        <span aria-label={label} className="inline-flex size-3.5 items-center justify-center align-middle text-foreground/55" data-external-library-marker="scanning" role="status">
          <LoaderCircle aria-hidden="true" className="animate-spin" size={14} strokeWidth={1.7} />
        </span>
      </AppTooltipTrigger>
      <AppTooltipContent>{label}</AppTooltipContent>
    </AppTooltip>
  );
}

function renderExternalTrailingLabelContent(row: ExternalTreeRowRecord, label: string) {
  if (!row.secondaryIconKind) {
    return null;
  }
  if (row.secondaryIconKind === 'recent') {
    return (
      <span className="inline-flex size-3.5 items-center justify-center align-middle text-foreground/45" data-external-library-marker="opened">
        <FileClock aria-hidden="true" className="-translate-y-[1px]" size={14} strokeWidth={1.7} />
      </span>
    );
  }
  return (
    <span aria-label={label} className="inline-flex size-3.5 items-center justify-center align-middle text-foreground/45">
      <HardDrive aria-hidden="true" className="-translate-y-[1px]" size={14} strokeWidth={1.7} />
    </span>
  );
}
