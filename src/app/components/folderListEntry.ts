import type { MouseEvent as ReactMouseEvent } from 'react';

import type { FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import type { FolderListShownLine } from '../../features/nodes/model/folderListLines';
import type { Node } from '../../features/nodes/model/nodeTypes';

/** One node in a list, table, or card view, with its text already worked out. */
export interface FolderListEntryProps {
  bulkSelected: boolean;
  dimmed?: boolean;
  highlighted: boolean;
  lines: FolderListShownLine[];
  look: FolderListViewLook;
  node: Node;
  /** Opens the topic directly (title click or double-click). */
  onOpen: (event: ReactMouseEvent) => void;
  /** Opens the right-click context menu for this entry (or the active multi-selection). */
  onContextMenu?: (event: ReactMouseEvent) => void;
  /** Selects this entry when clicking non-title area (supports Cmd/Ctrl and Shift). */
  onSelect: (event: ReactMouseEvent) => void;
  picked: boolean;
  title: string;
}
