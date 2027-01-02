import { useEffect } from 'react';

import { articleRepairTarget, requestWebPageRepair } from '../../features/webPageRepair/webPageRepairRequest';
import { subscribeBrowserPageRepair } from '../../shared/platform/desktop/browserPageRepair';
import { subscribeWhatsNewRequests } from '../../shared/platform/runtime/whatsNewRequests';
import { useUndoRouterSurfaceTracking } from '../hooks/undoRouter';

import { openWhatsNewView } from './feed/feedViewStore';
import { useDesktopResizeRemeasureBridge } from './useDesktopResizeRemeasureBridge';

/** Someone chose "Fix page capture" in the browser: it goes on here as if it was chosen in the app. */
function useBrowserPageRepairBridge() {
  useEffect(() => subscribeBrowserPageRepair((url) => {
    const target = articleRepairTarget(url);
    if (target) requestWebPageRepair(target);
  }), []);
}

/** Settings → About points at What's New, which shows in the workspace behind it. */
function useWhatsNewRequests(onCloseSettings: () => void) {
  useEffect(() => subscribeWhatsNewRequests(() => {
    onCloseSettings();
    openWhatsNewView();
  }), [onCloseSettings]);
}

export function useWorkspaceShellBridges({ onCloseSettings }: { onCloseSettings: () => void }) {
  useWhatsNewRequests(onCloseSettings);
  useDesktopResizeRemeasureBridge();
  useUndoRouterSurfaceTracking();
  useBrowserPageRepairBridge();
}
