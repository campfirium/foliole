import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { LINK_PANEL_WEBVIEW_PROPS } from '../../shared/platform/external/linkPanelUrlProbe';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';

import { FloatingWindow } from './FloatingWindow';
import { LinkPanelArticle } from './LinkPanelArticle';
import { LinkPanelTitleBar, LinkPanelToolbar } from './LinkPanelHeader';
import type { LinkPanelRecord } from './linkPanelState';
import { useLinkPanelView } from './linkPanelView';
import { type LinkPanelWebviewTag, useLinkPanelLifecycle } from './linkPanelWebview';
import { useFloatingWindow } from './useFloatingWindow';
import { useLinkPanelActions } from './useLinkPanelActions';
import { useLinkPanelArticle } from './useLinkPanelArticle';
import { useLinkPanelPageZoom } from './useLinkPanelPageZoom';

function LinkPanelCard(props: Omit<LinkPanelStackProps, 'panels'> & { index: number; panel: LinkPanelRecord }) {
  const { rect, startMove, startResize } = useFloatingWindow({
    anchorX: props.panel.anchorPoint?.x,
    index: props.index,
    sizeKey: 'linkPanelSize',
    top: props.anchorRootRef.current?.getBoundingClientRect().top
  });
  const webviewRef = useRef<LinkPanelWebviewTag | null>(null);
  useDismissibleSurface({ onDismiss: () => props.onClose(props.panel.id) });
  useLinkPanelLifecycle({ onStateChange: props.onStateChange, panelId: props.panel.id, webviewRef });

  const article = useLinkPanelArticle(webviewRef);
  const actions = useLinkPanelActions({ article, onClose: props.onClose, panel: props.panel, webviewRef });
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  useLinkPanelPageZoom(webviewRef, useLinkPanelView().pageZoom);

  useEffect(() => {
    const webview = webviewRef.current;
    if (webview && webview.src !== props.panel.currentUrl) {
      webview.src = props.panel.currentUrl;
    }
  }, [props.panel.currentUrl]);

  return (
    <FloatingWindow label={props.panel.title || props.panel.currentUrl} onResizeStart={startResize} rect={rect} role="dialog">
      <LinkPanelTitleBar actions={actions} onDragStart={startMove} onMenuOpenChange={setIsMenuOpen} panel={props.panel} />
      {actions.compact ? null : (
        <LinkPanelToolbar actions={actions} onMenuOpenChange={setIsMenuOpen} url={props.panel.currentUrl} />
      )}
      <div className="relative min-h-0 flex-1">
        <webview
          {...LINK_PANEL_WEBVIEW_PROPS}
          className="h-full w-full bg-canvas"
          ref={webviewRef}
          src={props.panel.currentUrl}
        />
        <LinkPanelArticle article={article} title={props.panel.title} url={props.panel.currentUrl} />
        {/* A click on the web page never reaches the app, so an open menu would not close on it. */}
        {isMenuOpen ? <div aria-hidden="true" className="absolute inset-0" /> : null}
      </div>
    </FloatingWindow>
  );
}

export interface LinkPanelStackProps {
  anchorRootRef: RefObject<HTMLDivElement | null>;
  onClose: (panelId: string) => void;
  onStateChange: (panelId: string, state: Partial<Pick<LinkPanelRecord, 'canGoBack' | 'canGoForward' | 'currentUrl' | 'title'>>) => void;
  panels: LinkPanelRecord[];
}

export function LinkPanelStack(props: LinkPanelStackProps) {
  const t = useTranslation();

  if (props.panels.length === 0) {
    return null;
  }

  return (
    <div aria-label={t('desktop.linkPanels.region')} className="pointer-events-none fixed inset-0 z-workspace-overlay">
      {props.panels.map((panel, index) => (
        <LinkPanelCard
          anchorRootRef={props.anchorRootRef}
          index={index}
          key={panel.id}
          onClose={props.onClose}
          onStateChange={props.onStateChange}
          panel={panel}
        />
      ))}
    </div>
  );
}
