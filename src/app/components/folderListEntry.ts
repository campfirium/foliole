import type { MouseEvent as ReactMouseEvent } from 'react';

import type { FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import type { FolderListShownLine } from '../../features/nodes/model/folderListLines';
import type { Node } from '../../features/nodes/model/nodeTypes';

/** One node in a list or card view, with its text already worked out. */
export interface FolderListEntryProps {
  bulkSelected: boolean;
  dimmed?: boolean;
  hasAnyPicked?: boolean;
  highlighted: boolean;
  lines: FolderListShownLine[];
  look: FolderListViewLook;
  node: Node;
  onClick: (event: ReactMouseEvent) => void;
  onOpenTitle?: (event: ReactMouseEvent) => void;
  /** Present whenever the list is not being edited. */
  onPick: ((range: boolean) => void) | undefined;
  picked: boolean;
  title: string;
}
