import { canNodeAcceptMovedChildren } from '../../features/nodes/model/nodeContainers';
import { canNodeBeMoved } from '../../features/nodes/model/nodeMovementRules';
import { isTrashNode, isVirtualRootNode } from '../../features/nodes/model/specialNodes';
import type { WorkspaceMoveNavigation } from '../../store/workspaceMoveNodes';
import { isNodeInSubtree } from '../../store/workspaceNodeTreeOrder';
import { readRecentMoveFolders, recordRecentMoveFolder } from '../components/moveFolderRecents';
import { isCurrentViewTopicSnapshotStillCurrent, type CurrentViewTopicSnapshot } from '../currentViewTopicSnapshot';

import { toSearchNodesById } from './appControllerHelpers';
import type { useWorkspaceControllerState, useWorkspaceSelectors } from './appControllerState';
import type { AppGoToNodeState } from './appGoToNodeState';

function collectValidMoveSourceSnapshots(args: {
  activeNodeId: string | null;
  nodesById: ReturnType<typeof useWorkspaceSelectors>['nodesById'];
  sourceSnapshot: CurrentViewTopicSnapshot[] | null;
  trashedNodeIds: string[];
}): CurrentViewTopicSnapshot[] {
  const trashedNodeIdSet = new Set(args.trashedNodeIds);
  if (args.sourceSnapshot) {
    return args.sourceSnapshot.filter((snapshot) => {
      const node = args.nodesById[snapshot.id];
      return isCurrentViewTopicSnapshotStillCurrent(snapshot, node, trashedNodeIdSet) && canNodeBeMoved(node);
    });
  }
  const activeNode = args.activeNodeId ? args.nodesById[args.activeNodeId] : undefined;
  if (!args.activeNodeId || !canNodeBeMoved(activeNode) || trashedNodeIdSet.has(args.activeNodeId)) {
    return [];
  }
  return [{
    anchorLink: activeNode?.anchorLink ?? null,
    id: args.activeNodeId,
    kind: activeNode?.kind ?? 'topic',
    parentNodeId: activeNode?.parentNodeId ?? null
  }];
}

function isMoveTargetForAllSources(args: {
  nodesById: ReturnType<typeof useWorkspaceSelectors>['nodesById'];
  sources: CurrentViewTopicSnapshot[];
  targetNodeId: string;
  nodeOrder: string[];
  trashedNodeIds: ReadonlySet<string>;
}) {
  const target = args.nodesById[args.targetNodeId];
  if (target?.kind !== 'folder' || isTrashNode(target) || isVirtualRootNode(target) ||
    args.trashedNodeIds.has(args.targetNodeId)) {
    return false;
  }
  if (args.sources.every((source) => source.parentNodeId === args.targetNodeId)) {
    return false;
  }
  return args.sources.every((source) =>
    source.id !== args.targetNodeId && !isNodeInSubtree(args.targetNodeId, source.id, args.nodesById) &&
    canNodeAcceptMovedChildren(
      args.targetNodeId,
      args.nodeOrder,
      args.nodesById,
      source.id,
      args.trashedNodeIds
    )
  );
}

export interface AppMoveToNodeState extends Omit<AppGoToNodeState, 'onOpenNode'> {
  onOpenNode: (nodeId: string, navigation?: WorkspaceMoveNavigation) => void | Promise<void>;
}

export function buildControllerMoveToNodeState(args: {
  runtime: ReturnType<typeof useWorkspaceControllerState>['runtime'];
  ws: ReturnType<typeof useWorkspaceSelectors>;
}): AppMoveToNodeState {
  const isOpen = args.runtime.isMoveToNodePaletteOpen;
  const sourceSnapshots = isOpen
    ? collectValidMoveSourceSnapshots({
      activeNodeId: args.ws.activeNodeId,
      nodesById: args.ws.nodesById,
      sourceSnapshot: args.runtime.moveToNodeSourceSnapshot,
      trashedNodeIds: args.ws.trashedNodeIds
    })
    : [];
  const trashedTargets = new Set(args.ws.trashedNodeIds);
  const targetNodeOrder = sourceSnapshots.length > 0
    ? args.ws.nodeOrder.filter((nodeId) => {
        return isMoveTargetForAllSources({
          nodeOrder: args.ws.nodeOrder,
          nodesById: args.ws.nodesById,
          sources: sourceSnapshots,
          targetNodeId: nodeId,
          trashedNodeIds: trashedTargets
        });
      })
    : [];

  return {
    isOpen,
    nodeOrder: targetNodeOrder,
    nodesById: isOpen ? toSearchNodesById(args.ws.nodesById) : {},
    recentNodeIds: isOpen ? readRecentMoveFolders() : [],
    trashedNodeIds: args.ws.trashedNodeIds,
    onClose: args.runtime.closeMoveToNodePalette,
    async onOpenNode(nodeId, navigation = 'stay') {
      const validSourceIds = collectValidMoveSourceSnapshots({
        activeNodeId: args.ws.activeNodeId,
        nodesById: args.ws.nodesById,
        sourceSnapshot: args.runtime.moveToNodeSourceSnapshot,
        trashedNodeIds: args.ws.trashedNodeIds
      }).map((snapshot) => snapshot.id);
      if (validSourceIds.length === 0) {
        args.runtime.closeMoveToNodePalette();
        return;
      }
      if (!targetNodeOrder.includes(nodeId)) return;
      if (await args.ws.moveNodes(validSourceIds, nodeId, 'child', navigation)) {
        recordRecentMoveFolder(nodeId);
        args.runtime.closeMoveToNodePalette();
      }
    }
  };
}
