import {
  canDismissNode,
  canPostponeTopic,
  canRelearnNode,
  canToggleSequentialReading,
  hasShelveTopicTarget,
  hasUnshelveTopicTarget
} from '../../features/nodes/components/nodeListContextMenuReview';
import { canNodeBeMoved } from '../../features/nodes/model/nodeMovementRules';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { toWorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';

export const POSTPONE_DAY_OPTIONS = [1, 3, 7, 14, 30] as const;

export type FolderListPickAction =
  | 'delete'
  | 'dismiss'
  | 'move'
  | 'postpone'
  | 'priority'
  | 'relearn'
  | 'sequential'
  | 'shelve'
  | 'unshelve';

export interface FolderListPickResult {
  action: FolderListPickAction;
  count: number;
  /** The recorded step `undo` takes back; once anything else is recorded or it is undone, the offer is over. */
  entryId?: string | undefined;
  undo: () => void;
}

/** Which of the picked nodes each batch action can be applied to. */
export function resolvePickTargets(nodeIds: readonly string[], nodesById: Record<string, Node>) {
  const nodes = nodeIds.flatMap((id) => nodesById[id] ?? []);
  const listNodes = toWorkspaceListNodesById(nodesById);
  return {
    delete: nodes.filter((node) => !node.specialKind).map((node) => node.id),
    dismiss: nodeIds.filter((id) => canDismissNode(listNodes[id])),
    move: nodes.filter((node) => node.kind === 'topic' && canNodeBeMoved(node)),
    postpone: nodeIds.filter((id) => canPostponeTopic(listNodes[id])),
    relearn: nodeIds.filter((id) => canRelearnNode(listNodes[id])),
    sequential: nodeIds.filter((id) => canToggleSequentialReading(listNodes[id], listNodes)),
    shelve: nodeIds.filter((id) => hasShelveTopicTarget([id], listNodes)),
    unshelve: nodeIds.filter((id) => hasUnshelveTopicTarget([id], listNodes))
  };
}
