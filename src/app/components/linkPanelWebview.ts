import { useEffect } from 'react';
import type { RefObject } from 'react';

import type { LinkPanelRecord } from './linkPanelState';

export type LinkPanelWebviewTag = HTMLElement & {
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  getWebContentsId: () => number;
  goBack: () => void;
  goForward: () => void;
  setZoomFactor: (factor: number) => void;
  insertCSS: (css: string) => Promise<string>;
  src: string;
};

const EMBEDDED_SCROLLBAR_CSS = `
  html, body {
    scrollbar-color: color-mix(in srgb, CanvasText 18%, transparent) transparent;
    scrollbar-width: thin;
  }
  ::-webkit-scrollbar {
    width: 12px;
    height: 12px;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    border: 2px solid transparent;
    border-radius: 999px;
    background-clip: padding-box;
    background-color: color-mix(in srgb, CanvasText 18%, transparent);
  }
`;

function syncLinkPanelState(
  ref: RefObject<LinkPanelWebviewTag | null>,
  panelId: string,
  onStateChange: (panelId: string, state: Partial<Pick<LinkPanelRecord, 'canGoBack' | 'canGoForward' | 'currentUrl' | 'title'>>) => void
) {
  const webview = ref.current;
  if (!webview) {
    return;
  }
  onStateChange(panelId, {
    canGoBack: webview.canGoBack(),
    canGoForward: webview.canGoForward(),
    currentUrl: webview.src,
    title: webview.getAttribute('data-page-title')?.trim() || webview.src
  });
}

export function useLinkPanelLifecycle(args: {
  onStateChange: (panelId: string, state: Partial<Pick<LinkPanelRecord, 'canGoBack' | 'canGoForward' | 'currentUrl' | 'title'>>) => void;
  panelId: string;
  webviewRef: RefObject<LinkPanelWebviewTag | null>;
}) {
  useEffect(() => {
    const webview = args.webviewRef.current;
    if (!webview) {
      return;
    }

    const handleNavigation = () => syncLinkPanelState(args.webviewRef, args.panelId, args.onStateChange);
    const handleDomReady = () => {
      void webview.insertCSS(EMBEDDED_SCROLLBAR_CSS).catch(() => undefined);
      handleNavigation();
    };
    const handleTitleUpdate = (event: Event) => {
      const nextTitle = (event as Event & { title?: string }).title?.trim();
      if (nextTitle) {
        webview.setAttribute('data-page-title', nextTitle);
      }
      handleNavigation();
    };

    webview.addEventListener('dom-ready', handleDomReady);
    webview.addEventListener('did-navigate', handleNavigation);
    webview.addEventListener('did-navigate-in-page', handleNavigation);
    webview.addEventListener('did-stop-loading', handleNavigation);
    webview.addEventListener('page-title-updated', handleTitleUpdate);

    return () => {
      webview.removeEventListener('dom-ready', handleDomReady);
      webview.removeEventListener('did-navigate', handleNavigation);
      webview.removeEventListener('did-navigate-in-page', handleNavigation);
      webview.removeEventListener('did-stop-loading', handleNavigation);
      webview.removeEventListener('page-title-updated', handleTitleUpdate);
    };
  }, [args.onStateChange, args.panelId, args.webviewRef]);
}
