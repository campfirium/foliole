import { useEffect, useRef } from 'react';

import { onGlobalCaptureNavigate } from '../../shared/platform/runtimeShellEvents';

import { openArrivingNode, refreshArrivingNode } from './openArrivingWorkspaceNode';

export function useGlobalCaptureNavigation(onSelectNode: (nodeId: string) => Promise<void> | void) {
  const onSelectNodeRef = useRef(onSelectNode);
  useEffect(() => {
    onSelectNodeRef.current = onSelectNode;
  }, [onSelectNode]);

  useEffect(() => {
    let isDisposed = false;
    let unlisten: (() => void) | null = null;
    void onGlobalCaptureNavigate(({ nodeId }) => {
      void refreshArrivingNode(nodeId, 'global-capture-navigation').catch(() => undefined).then(async () => {
        if (!isDisposed) await openArrivingNode(nodeId, onSelectNodeRef.current, () => !isDisposed);
      });
    }).then((nextUnlisten) => {
      if (isDisposed) {
        nextUnlisten?.();
      } else {
        unlisten = nextUnlisten;
      }
    });
    return () => {
      isDisposed = true;
      unlisten?.();
    };
  }, []);
}
