import type { WorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';
import type { WorkspaceBrowseRootIntent } from '../../store/workspaceBrowseRoot';

import { buildGoToNodeState } from './appControllerHelpers';
import type { useWorkspaceSelectors } from './appControllerState';

interface GoToNodeStateArgs {
  externalView?: {
    closeExternalView: () => void;
  };
  nav: {
    handleSelectNode: (nodeId: string, focusAnchor?: null, browseRootIntent?: WorkspaceBrowseRootIntent) => void;
  };
  runtime: {
    isGoToNodePaletteOpen: boolean;
    recentNodeIds: string[];
    recordRecentNode: (nodeId: string) => void;
    setIsGoToNodePaletteOpen: (open: boolean) => void;
  };
  trash: {
    closeTrashView: () => void;
  };
  virtualView?: {
    restoreBrowseView: () => void;
  };
  ws: {
    nodeOrder: string[];
    nodesById: ReturnType<typeof useWorkspaceSelectors>['nodesById'];
    trashedNodeIds: string[];
  };
}

export interface AppGoToNodeState {
  isOpen: boolean;
  nodeOrder: string[];
  nodesById: WorkspaceListNodesById;
  onClose: () => void;
  onOpenNode: (nodeId: string) => void;
  recentNodeIds: string[];
  trashedNodeIds: string[];
}

export function buildControllerGoToNodeState(args: GoToNodeStateArgs): AppGoToNodeState {
  const isOpen = args.runtime.isGoToNodePaletteOpen;
  return buildGoToNodeState(
    isOpen,
    isOpen ? args.ws.nodeOrder : [],
    isOpen ? args.ws.nodesById : {},
    args.runtime.recentNodeIds,
    args.ws.trashedNodeIds,
    () => args.runtime.setIsGoToNodePaletteOpen(false),
    (nodeId) => {
      args.runtime.recordRecentNode(nodeId);
      args.trash.closeTrashView();
      args.externalView?.closeExternalView();
      args.virtualView?.restoreBrowseView();
      args.nav.handleSelectNode(nodeId, null, 'target-context');
      args.runtime.setIsGoToNodePaletteOpen(false);
    }
  );
}
