import { useEffect } from 'react';

import { articleRepairTarget, requestWebPageRepair } from '../../features/webPageRepair/webPageRepairRequest';
import { subscribeBrowserPageRepair } from '../../shared/platform/desktop/browserPageRepair';
import { useUndoRouterSurfaceTracking } from '../hooks/undoRouter';

import { useDesktopResizeRemeasureBridge } from './useDesktopResizeRemeasureBridge';

/** Someone chose "Fix page capture" in the browser: it goes on here as if it was chosen in the app. */
function useBrowserPageRepairBridge() {
  useEffect(() => subscribeBrowserPageRepair((url) => {
    const target = articleRepairTarget(url);
    if (target) requestWebPageRepair(target);
  }), []);
}

export function useWorkspaceShellBridges() {
  useDesktopResizeRemeasureBridge();
  useUndoRouterSurfaceTracking();
  useBrowserPageRepairBridge();
}
