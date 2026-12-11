import { useEffect, useMemo, useRef } from 'react';

import { FEED_LIST_WIDTH_DEFAULT } from '../../../features/settings/model/sidebarLayoutPreference';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { loadFeedLayoutPreference, saveFeedLayoutPreference } from '../../../store/workspaceLayoutPrefs';
import type { WorkspaceRightPanelId } from '../WorkspaceTopToolbar';

import { useFeedMode } from './FeedModeContext';
import { formatFeedModeMarkdown } from './FeedModeDocument';
import { useFeedManaging } from './feedViewStore';
import { useFeedLibraryTopic } from './useFeedLibraryTopic';

/** The right sidebar panels that mean something next to a Feed post. */
export const FEED_RIGHT_PANEL_IDS: readonly WorkspaceRightPanelId[] = ['outline', 'assistant'];

interface FeedLayoutChrome {
  activeRightPanelId: WorkspaceRightPanelId;
  /** While the window's sidebar tiers are active they hold each surface's widths and collapse states. */
  compactSidebars?: { tiered?: boolean };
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

/**
 * Puts `target` on the workspace, one field at a time and only where it differs from `from`.
 * `chromeRef` is updated at once, because the props only catch up on the next render and an
 * effect cleanup that runs before it (React Strict Mode in dev) would otherwise read the old layout
 * and store it as the other side's.
 */
function applyLayout(
  chromeRef: { current: FeedLayoutChrome },
  from: Pick<FeedLayoutChrome, 'activeRightPanelId' | 'isListCollapsed' | 'isRightSidebarCollapsed' | 'listWidth' | 'rightSidebarWidth'>,
  target: Pick<FeedLayoutChrome, 'activeRightPanelId' | 'isListCollapsed' | 'isRightSidebarCollapsed' | 'listWidth' | 'rightSidebarWidth'>
) {
  const chrome = chromeRef.current;
  if (target.listWidth !== from.listWidth) chrome.onSetListWidth(target.listWidth);
  if (target.rightSidebarWidth !== from.rightSidebarWidth) chrome.onSetRightSidebarWidth(target.rightSidebarWidth);
  if (target.isListCollapsed !== from.isListCollapsed) chrome.onToggleListVisibility();
  if (target.isRightSidebarCollapsed !== from.isRightSidebarCollapsed) chrome.onToggleRightSidebarVisibility();
  if (target.activeRightPanelId !== from.activeRightPanelId) chrome.setActiveRightPanelId(target.activeRightPanelId);
  chromeRef.current = { ...chrome, ...target };
}

/**
 * While Feed is open the workspace follows Feed's own remembered layout: list and right sidebar
 * widths, both collapse states and the right sidebar panel (the sidebar starts collapsed).
 * Leaving Feed stores that layout and puts the library's back. With sidebar tiers active the tiers
 * (one set per surface) own widths and collapse states, so only the right sidebar panel is swapped.
 */
export function useFeedWorkspaceLayout(chrome: FeedLayoutChrome) {
  const open = Boolean(useFeedMode());
  const tiered = Boolean(chrome.compactSidebars?.tiered);
  const chromeRef = useRef(chrome);
  chromeRef.current = chrome;
  useEffect(() => {
    if (!open) return undefined;
    const library = chromeRef.current;
    const feed = loadFeedLayoutPreference({ listWidth: FEED_LIST_WIDTH_DEFAULT, rightSidebarWidth: library.rightSidebarWidth });
    applyLayout(chromeRef, library, tiered
      ? { ...library, activeRightPanelId: feed.rightPanel }
      : {
        activeRightPanelId: feed.rightPanel,
        isListCollapsed: feed.listCollapsed,
        isRightSidebarCollapsed: feed.rightSidebarCollapsed,
        listWidth: feed.listWidth,
        rightSidebarWidth: feed.rightSidebarWidth
      });
    return () => {
      const current = chromeRef.current;
      saveFeedLayoutPreference({
        ...(tiered ? feed : {
          listCollapsed: current.isListCollapsed,
          listWidth: current.listWidth,
          rightSidebarCollapsed: current.isRightSidebarCollapsed,
          rightSidebarWidth: current.rightSidebarWidth
        }),
        rightPanel: current.activeRightPanelId === 'assistant' ? 'assistant' : 'outline'
      });
      applyLayout(chromeRef, current, tiered ? { ...current, activeRightPanelId: library.activeRightPanelId } : library);
    };
  }, [open, tiered]);
}

/** Applies {@link useFeedWorkspaceLayout} from inside the Feed provider. */
export function FeedWorkspaceLayoutSync(props: FeedLayoutChrome) {
  useFeedWorkspaceLayout(props);
  return null;
}

/** The open post's outline for the right sidebar, read from the post as the reader shows it. */
export function useFeedOutlineDocument() {
  const { t } = useLocalization();
  const feed = useFeedMode();
  const managing = useFeedManaging();
  const current = feed?.current ?? null;
  const readerRef = feed?.readerRef;
  const savedTopic = useFeedLibraryTopic(managing ? null : current);
  return useMemo(() => {
    if (!readerRef) return undefined;
    const content = managing || !current
      ? ''
      : savedTopic.kind === 'topic'
        ? savedTopic.content
        : savedTopic.kind === 'loading'
          ? ''
          : formatFeedModeMarkdown(current);
    const contextId = managing
      ? 'feed:managing'
      : current
        ? (savedTopic.kind === 'topic' ? `feed:${current.id}:${savedTopic.nodeId}` : `feed:${current.id}`)
        : 'feed';
    // With no post open the outline stays empty rather than falling back to the library's Topic.
    return {
      activePosition: 0,
      content,
      contextId,
      emptyDescription: t('desktop.feed.outline.noPost'),
      onRevealPosition: (position: number) => readerRef.current?.revealPosition(position)
    };
  }, [current, managing, readerRef, savedTopic, t]);
}
