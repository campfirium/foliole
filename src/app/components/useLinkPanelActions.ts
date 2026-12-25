import { useState } from 'react';
import type { RefObject } from 'react';

import type { LinkPanelSaveStatus } from '../../../lib/platform/nativeWebPageRuleContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../shared/localization/translations';
import { saveLinkPanelPage } from '../../shared/platform/external/linkPanelArticle';
import { openExternalUrl } from '../../shared/platform/runtimeExternalNavigation';
import { showAppRuntimeNotice, type AppRuntimeNoticeTone } from '../../shared/ui/AppRuntimeNotice';

import type { LinkPanelRecord } from './linkPanelState';
import { changeLinkPanelView, LINK_PANEL_ZOOM, useLinkPanelView } from './linkPanelView';
import type { LinkPanelWebviewTag } from './linkPanelWebview';
import type { useLinkPanelArticle } from './useLinkPanelArticle';

const SAVE_NOTICES: Record<LinkPanelSaveStatus, [TranslationKey, AppRuntimeNoticeTone]> = {
  existing: ['desktop.linkPanels.inLibrary', 'info'],
  failed: ['desktop.linkPanels.saveFailed', 'error'],
  no_article: ['desktop.linkPanels.saveNoText', 'info'],
  restored: ['desktop.feed.restoredNotice', 'success'],
  saved: ['desktop.feed.savedNotice', 'success']
};

/** Everything a link panel can do, for its buttons and its menus alike. */
export function useLinkPanelActions(args: {
  article: ReturnType<typeof useLinkPanelArticle>;
  onClose: (panelId: string) => void;
  panel: LinkPanelRecord;
  webviewRef: RefObject<LinkPanelWebviewTag | null>;
}) {
  const { article, panel, webviewRef } = args;
  const t = useTranslation();
  const view = useLinkPanelView();
  const [isSaving, setIsSaving] = useState(false);
  const zoomKey = article.view === 'page' ? 'pageZoom' : 'textZoom';

  const save = async () => {
    const webview = webviewRef.current;
    if (!webview || isSaving) return;
    const address = webview.src;
    setIsSaving(true);
    const status = await saveLinkPanelPage(webview.getWebContentsId()).catch((): LinkPanelSaveStatus => 'failed');
    setIsSaving(false);
    if (status !== 'failed' && status !== 'no_article' && webview.src === address) article.markInLibrary();
    const [message, tone] = SAVE_NOTICES[status];
    showAppRuntimeNotice(t(message), tone);
  };
  const copyAddress = () => navigator.clipboard.writeText(panel.currentUrl)
    .then(() => showAppRuntimeNotice(t('desktop.linkPanels.addressCopied'), 'success'))
    .catch(() => showAppRuntimeNotice(t('desktop.linkPanels.addressCopyFailed')));

  return {
    canGoBack: panel.canGoBack,
    canGoForward: panel.canGoForward,
    close: () => args.onClose(panel.id),
    compact: view.compact,
    copyAddress: () => void copyAddress(),
    goBack: () => webviewRef.current?.goBack(),
    goForward: () => webviewRef.current?.goForward(),
    hasText: article.content !== null,
    inLibrary: article.inLibrary,
    isSaving,
    openInBrowser: () => void openExternalUrl(panel.currentUrl),
    save: () => void save(),
    showsText: article.view !== 'page',
    toggleCompact: () => changeLinkPanelView({ compact: !view.compact }),
    toggleText: article.toggle,
    zoom: view[zoomKey],
    zoomBy: (direction: -1 | 1) => changeLinkPanelView({ [zoomKey]: view[zoomKey] + direction * LINK_PANEL_ZOOM.step })
  };
}

export type LinkPanelActions = ReturnType<typeof useLinkPanelActions>;
