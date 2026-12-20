import { Trash2 } from 'lucide-react';

import type { FolderTopicItemCommandDefinition } from '../../../../lib/core/nodes/folderTopicItemCommands';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';

import { NodeListContextMenuItems } from './NodeListContextMenuItems';
import { NodeContextMenuItem, NodeContextMenuSeparator } from './nodeListContextMenuPresentation';

import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuLabel, AppDropdownMenuTrigger } from '@/shared/ui';

export interface NodeListContextMenuProps {
  emptyTrashAction?: { disabled: boolean; onSelect: () => void };
  createCommands: readonly FolderTopicItemCommandDefinition[];
  isTrashMenu: boolean;
  left: number;
  onClose: () => void;
  readwiseOriginalEpubTargetId?: string | null;
  pdfExportTargetId?: string | null;
  onCreateCommand: (commandId: string) => void;
  onCreateTopicFromClipboard?: () => void;
  onAddToDive?: () => void;
  onAddToVirtualFolder?: () => void;
  onDeleteNode: () => void;
  onDeleteNodePermanently: () => void;
  onDismissEntireTopic?: () => void;
  onDismissNode?: () => void;
  onMergeHighlightsIntoTopic?: () => void;
  onMoveToNode?: () => void;
  onOpenReviewScheduling?: () => void;
  onOpenPostponeTopic?: () => void;
  onPasteIntoNode?: () => void;
  onPreviewReview?: () => void;
  membershipSourceLabel?: string;
  removeMembershipLabel?: 'desktop.nodeList.menu.removeFromDive' | 'desktop.nodeList.menu.removeDirectVirtualReference';
  onRemoveFromCurrentVirtualFolder?: () => void;
  onRenameNode?: () => void;
  onReturnNode?: () => void;
  onRestoreNode: () => void;
  onShelveTopic?: () => void;
  onToggleSequentialReading?: () => void;
  onUnshelveTopic?: () => void;
  showDeleteAction?: boolean;
  showAddToVirtualFolderAction?: boolean;
  showCreateTopicFromClipboardAction?: boolean;
  showDismissEntireTopicAction?: boolean;
  showDismissAction?: boolean;
  showMergeHighlightsIntoTopicAction?: boolean;
  showMoveToNodeAction?: boolean;
  showReviewSchedulingAction?: boolean;
  showPostponeTopicAction?: boolean;
  showPasteIntoNodeAction?: boolean;
  showRemoveFromCurrentVirtualFolderAction?: boolean;
  showRenameAction?: boolean;
  showRootCreateOnly?: boolean;
  showReturnAction?: boolean;
  showShelveTopicAction?: boolean;
  showSequentialReadingAction?: boolean;
  showUnshelveTopicAction?: boolean;
  sequentialReadingEnabled?: boolean;
  top: number;
}

export function NodeListContextMenu(props: NodeListContextMenuProps) {
  const t = useTranslation();
  const { emptyTrashAction, left, onClose, top } = props;
  return (
    <AppDropdownMenu onOpenChange={(open) => (open ? undefined : onClose())} open>
      <AppDropdownMenuTrigger asChild>
        <button
          aria-hidden="true"
          className="pointer-events-none fixed h-0 w-0 opacity-0"
          style={{ left: `${left}px`, top: `${top}px` }}
          type="button"
        />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent
        align="start"
        className="min-w-[224px] p-2"
        onCloseAutoFocus={(event) => event.preventDefault()}
        onContextMenu={(event) => event.preventDefault()}
        sideOffset={0}
      >
        {props.membershipSourceLabel ? <AppDropdownMenuLabel>{props.membershipSourceLabel}</AppDropdownMenuLabel> : null}
        <NodeListContextMenuItems {...props} />
        {emptyTrashAction ? (
          <>
            <NodeContextMenuSeparator />
            <NodeContextMenuItem {...emptyTrashAction} icon={Trash2} tone="destructive">
              {t('desktop.nodeList.emptyTrash')}
            </NodeContextMenuItem>
          </>
        ) : null}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
