import { useEffect } from 'react';
import type { RefObject } from 'react';

import { getAppDisplayScalePercent } from '../../features/settings/model/displayScaleSettings';

import type { LinkPanelWebviewTag } from './linkPanelWebview';

/** Zooms the web page. Chromium keeps a zoom per site, so it is set again on every page the panel opens. */
export function useLinkPanelPageZoom(webviewRef: RefObject<LinkPanelWebviewTag | null>, percent: number) {
  useEffect(() => {
    const webview = webviewRef.current;
    if (!webview) return undefined;
    const apply = () => {
      try {
        webview.setZoomFactor((percent / 100) * (getAppDisplayScalePercent() / 100));
      } catch {
        // No page is attached yet; dom-ready applies it.
      }
    };
    apply();
    webview.addEventListener('did-navigate', apply);
    webview.addEventListener('dom-ready', apply);
    return () => {
      webview.removeEventListener('did-navigate', apply);
      webview.removeEventListener('dom-ready', apply);
    };
  }, [percent, webviewRef]);
}
