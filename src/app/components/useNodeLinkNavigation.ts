import { useEffect, useRef } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { subscribeNodeLinkOpen } from '../../shared/platform/runtime/nodeLinkOpen';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { isCanonicalTrashedNodeId } from '../../shared/workspaceCanonicalSelectors';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { openArrivingNode, refreshArrivingNode } from './openArrivingWorkspaceNode';

function canOpenNode(nodeId: string) {
  const state = useWorkspaceStore.getState();
  return Boolean(state.nodesById[nodeId]) && !isCanonicalTrashedNodeId(state, nodeId);
}

/** Opens content named by a `foliole://` link. Of several links in a row, the last one wins. */
export function useNodeLinkNavigation(isReady: boolean, onSelectNode: (nodeId: string) => Promise<void> | void) {
  const t = useTranslation();
  const current = useRef({ onSelectNode, t });
  current.current = { onSelectNode, t };

  useEffect(() => {
    if (!isReady) return undefined;
    let revision = 0;
    const unsubscribe = subscribeNodeLinkOpen((nodeId) => {
      revision += 1;
      const requested = revision;
      const isCurrent = () => requested === revision;
      void (async () => {
        // The content may have just been created by an agent or another window.
        if (nodeId) await refreshArrivingNode(nodeId, 'node-link').catch(() => undefined);
        if (!isCurrent()) return;
        if (!canOpenNode(nodeId)) {
          showAppRuntimeNotice(current.current.t('desktop.nodeLink.missing'));
          return;
        }
        await openArrivingNode(nodeId, current.current.onSelectNode, isCurrent);
      })();
    });
    return () => {
      revision += 1;
      unsubscribe();
    };
  }, [isReady]);
}
