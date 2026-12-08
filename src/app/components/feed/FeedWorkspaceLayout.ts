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
  onToggleRightSidebarVisibility: () => void;
  setActiveRightPanelId: (panelId: WorkspaceRightPanelId) => void;
}

/**
 * While Feed is open the list column and the right sidebar follow Feed's own remembered layout
 * (sidebar collapsed until opened there); leaving Feed stores it and puts the library's back.
 */
export function useFeedWorkspaceLayout(chrome: FeedLayoutChrome) {
  const open = Boolean(useFeedMode());
  const chromeRef = useRef(chrome);
  chromeRef.current = chrome;
  useEffect(() => {
    if (!open) return undefined;
    const library = chromeRef.current;
    const feed = loadFeedLayoutPreference({ listWidth: library.listWidth });
    if (!library.isListCollapsed && feed.listWidth !== library.listWidth) library.onSetListWidth(feed.listWidth);
    if (feed.rightSidebarCollapsed !== library.isRightSidebarCollapsed) library.onToggleRightSidebarVisibility();
    if (!FEED_RIGHT_PANEL_IDS.includes(library.activeRightPanelId)) library.setActiveRightPanelId('outline');
    return () => {
      const current = chromeRef.current;
      saveFeedLayoutPreference({ listWidth: current.listWidth, rightSidebarCollapsed: current.isRightSidebarCollapsed });
      if (!current.isListCollapsed && current.listWidth !== library.listWidth) current.onSetListWidth(library.listWidth);
      if (current.isRightSidebarCollapsed !== library.isRightSidebarCollapsed) current.onToggleRightSidebarVisibility();
      if (current.activeRightPanelId !== library.activeRightPanelId) current.setActiveRightPanelId(library.activeRightPanelId);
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
      onRevealPosition: (position: number) => readerRef.current?.revealPosition(position)
    };
  }, [current, locale, readerRef, t]);
}
