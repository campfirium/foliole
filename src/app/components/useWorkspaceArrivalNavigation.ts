import { useCallback } from 'react';

import { closeFeedView } from './feed/feedViewStore';
import { useGlobalCaptureNavigation } from './useGlobalCaptureNavigation';
import { useNodeLinkNavigation } from './useNodeLinkNavigation';
import type { WorkspaceLayoutProps } from './workspaceLayoutGroupedProps';

/** Opens content the user reached from outside the workspace: a capture notice or a Foliole link. */
export function useWorkspaceArrivalNavigation(
  isAppReady: boolean,
  { imports, navigation, settings }: Pick<WorkspaceLayoutProps, 'imports' | 'navigation' | 'settings'>
) {
  const openCapture = useCallback((nodeId: string) => {
    imports.onCloseImportManagement();
    navigation.onSelectNode(nodeId);
  }, [imports, navigation]);
  // A link can arrive while anything covers the workspace, so the content must come to the front.
  const openLinkedNode = useCallback((nodeId: string) => {
    closeFeedView();
    settings.onCloseSettings();
    imports.onCloseImportManagement();
    return navigation.onSelectNode(nodeId);
  }, [imports, navigation, settings]);
  useGlobalCaptureNavigation(openCapture);
  useNodeLinkNavigation(isAppReady, openLinkedNode);
}
