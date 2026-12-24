import { ArrowLeft, ArrowRight, ExternalLink, FileText, Globe, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { LINK_PANEL_WEBVIEW_PROPS } from '../../shared/platform/external/linkPanelUrlProbe';
import { openExternalUrl } from '../../shared/platform/runtimeExternalNavigation';
import { AppIconButton } from '../../shared/ui';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';

import { FloatingWindow } from './FloatingWindow';
import { LinkPanelArticle } from './LinkPanelArticle';
import type { LinkPanelRecord } from './linkPanelState';
import { type LinkPanelWebviewTag, useLinkPanelLifecycle } from './linkPanelWebview';
import { useFloatingWindow } from './useFloatingWindow';
import { useLinkPanelArticle } from './useLinkPanelArticle';

function LinkPanelHeader(props: {
  article: ReturnType<typeof useLinkPanelArticle>;
  onClose: (panelId: string) => void;
  onDragStart: (event: ReactPointerEvent<HTMLElement>) => void;
  panel: LinkPanelRecord;
  webviewRef: RefObject<LinkPanelWebviewTag | null>;
}) {
  const t = useTranslation();

  return (
    <header
      className="flex cursor-move items-center gap-2 border-b border-[var(--app-floating-divider-color)] bg-[var(--app-floating-muted-bg)] px-3 py-2"
      onPointerDown={props.onDragStart}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground">{props.panel.title || props.panel.currentUrl}</div>
        <div className="truncate text-[12px] text-foreground/60">{props.panel.currentUrl}</div>
      </div>
      <AppIconButton
        disabled={!props.panel.canGoBack}
        icon={<ArrowLeft className="size-4" />}
        label={t('desktop.linkPanels.back')}
        onClick={() => props.webviewRef.current?.goBack()}
      />
      <AppIconButton
        disabled={!props.panel.canGoForward}
        icon={<ArrowRight className="size-4" />}
        label={t('desktop.linkPanels.forward')}
        onClick={() => props.webviewRef.current?.goForward()}
      />
      {props.article.content === null ? null : (
        <AppIconButton
          icon={props.article.view === 'article' ? <Globe className="size-4" /> : <FileText className="size-4" />}
          label={t(props.article.view === 'article' ? 'desktop.linkPanels.showPage' : 'desktop.linkPanels.showText')}
          onClick={props.article.toggle}
        />
      )}
      <AppIconButton
        icon={<ExternalLink className="size-4" />}
        label={t('desktop.linkPanels.openInBrowser')}
        onClick={() => void openExternalUrl(props.panel.currentUrl)}
      />
      <AppIconButton
        icon={<X className="size-4" />}
        label={t('desktop.linkPanels.close')}
        onClick={() => props.onClose(props.panel.id)}
      />
    </header>
  );
}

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

  useEffect(() => {
    const webview = webviewRef.current;
    if (webview && webview.src !== props.panel.currentUrl) {
      webview.src = props.panel.currentUrl;
    }
  }, [props.panel.currentUrl]);

  return (
    <FloatingWindow label={props.panel.title || props.panel.currentUrl} onResizeStart={startResize} rect={rect} role="dialog">
      <LinkPanelHeader
        article={article}
        onClose={props.onClose}
        onDragStart={startMove}
        panel={props.panel}
        webviewRef={webviewRef}
      />
      <div className="relative min-h-0 flex-1">
        <webview
          {...LINK_PANEL_WEBVIEW_PROPS}
          className="h-full w-full bg-canvas"
          ref={webviewRef}
          src={props.panel.currentUrl}
        />
        <LinkPanelArticle article={article} title={props.panel.title} url={props.panel.currentUrl} />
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
