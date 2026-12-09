import { useEffect, useMemo, useRef } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { loadFeedLayoutPreference, saveFeedLayoutPreference } from '../../../store/workspaceLayoutPrefs';
import type { WorkspaceRightPanelId } from '../WorkspaceTopToolbar';

import { feedArticleMeta } from './FeedArticleReader';
import { useFeedMode } from './FeedModeContext';
import { formatFeedModeMarkdown } from './FeedModeDocument';

/** The right sidebar panels that mean something next to a Feed post. */
export const FEED_RIGHT_PANEL_IDS: readonly WorkspaceRightPanelId[] = ['outline', 'assistant'];

interface FeedLayoutChrome {
  activeRightPanelId: WorkspaceRightPanelId;
  isListCollapsed: boolean;
  isRightSidebarCollapsed: boolean;
  listWidth: number;
  onSetListWidth: (width: number) => void;
  onSetRightSidebarWidth: (width: number) => void;
  onToggleListVisibility: () => void;
  onToggleRightSidebarVisibility: () => void;
  rightSidebarWidth: number;
  setActiveRightPanelId: (panelId: WorkspaceRightPanelId) => void;
}

/** Puts `target` on the workspace, one field at a time and only where it differs from `from`. */
function applyLayout(
  chrome: FeedLayoutChrome,
  from: Pick<FeedLayoutChrome, 'activeRightPanelId' | 'isListCollapsed' | 'isRightSidebarCollapsed' | 'listWidth' | 'rightSidebarWidth'>,
  target: Pick<FeedLayoutChrome, 'activeRightPanelId' | 'isListCollapsed' | 'isRightSidebarCollapsed' | 'listWidth' | 'rightSidebarWidth'>
) {
  if (target.listWidth !== from.listWidth) chrome.onSetListWidth(target.listWidth);
  if (target.rightSidebarWidth !== from.rightSidebarWidth) chrome.onSetRightSidebarWidth(target.rightSidebarWidth);
  if (target.isListCollapsed !== from.isListCollapsed) chrome.onToggleListVisibility();
  if (target.isRightSidebarCollapsed !== from.isRightSidebarCollapsed) chrome.onToggleRightSidebarVisibility();
  if (target.activeRightPanelId !== from.activeRightPanelId) chrome.setActiveRightPanelId(target.activeRightPanelId);
}

/**
 * While Feed is open the workspace follows Feed's own remembered layout: list and right sidebar
 * widths, both collapse states and the right sidebar panel (the sidebar starts collapsed).
 * Leaving Feed stores that layout and puts the library's back.
 */
export function useFeedWorkspaceLayout(chrome: FeedLayoutChrome) {
  const open = Boolean(useFeedMode());
  const chromeRef = useRef(chrome);
  chromeRef.current = chrome;
  useEffect(() => {
    if (!open) return undefined;
    const library = chromeRef.current;
    const feed = loadFeedLayoutPreference({ listWidth: library.listWidth, rightSidebarWidth: library.rightSidebarWidth });
    applyLayout(library, library, {
      activeRightPanelId: feed.rightPanel,
      isListCollapsed: feed.listCollapsed,
      isRightSidebarCollapsed: feed.rightSidebarCollapsed,
      listWidth: feed.listWidth,
      rightSidebarWidth: feed.rightSidebarWidth
    });
    return () => {
      const current = chromeRef.current;
      saveFeedLayoutPreference({
        listCollapsed: current.isListCollapsed,
        listWidth: current.listWidth,
        rightPanel: current.activeRightPanelId === 'assistant' ? 'assistant' : 'outline',
        rightSidebarCollapsed: current.isRightSidebarCollapsed,
        rightSidebarWidth: current.rightSidebarWidth
      });
      applyLayout(current, current, library);
    };
  }, [open]);
}

/** Applies {@link useFeedWorkspaceLayout} from inside the Feed provider. */
export function FeedWorkspaceLayoutSync(props: FeedLayoutChrome) {
  useFeedWorkspaceLayout(props);
  return null;
}

/** The open post's outline for the right sidebar, read from the post as the reader shows it. */
export function useFeedOutlineDocument() {
  const { locale, t } = useLocalization();
  const feed = useFeedMode();
  const current = feed?.current ?? null;
  const readerRef = feed?.readerRef;
  return useMemo(() => {
    if (!readerRef) return undefined;
    // With no post open the outline stays empty rather than falling back to the library's Topic.
    return {
      activePosition: 0,
      content: current ? formatFeedModeMarkdown(current, feedArticleMeta(current, locale, t)) : '',
      contextId: current ? `feed:${current.id}` : 'feed',
      emptyDescription: t('desktop.feed.outline.noPost'),
      onRevealPosition: (position: number) => readerRef.current?.revealPosition(position)
    };
  }, [current, locale, readerRef, t]);
}
