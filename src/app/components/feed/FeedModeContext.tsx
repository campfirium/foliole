import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useCommandShortcutMap } from '../../../features/settings/context/hotkeySettingsContext';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { onWindowKeydownCapture } from '../../../shared/platform/keyboard';

import { useFeedArticle, useFeedArticleCommands } from './feedArticleActions';
import { focusFeedItemList } from './feedItemListFocus';
import { turnFeedPage } from './feedReaderPaging';
import { findAdjacentFeedScope } from './feedScopeStep';
import { getFeedSessionCollapsedGroups } from './feedViewSession';
import { handleFeedViewShortcut } from './feedViewShortcuts';
import { closeFeedView, getActiveFeedReaderAdapter, useFeedManaging, useFeedUnreadCounts, useFeedViewOpen } from './feedViewStore';
import { useFeedViewModel } from './useFeedViewModel';

export type FeedViewModel = ReturnType<typeof useFeedViewModel>;
export type FeedArticleCommands = ReturnType<typeof useFeedArticleCommands>;

/** What every Feed surface in the workspace frame reads while Feed is open. */
export interface FeedModeValue {
  commands: FeedArticleCommands;
  current: FeedItemWithLibraryMatch | null;
  model: FeedViewModel;
  /** Opens Settings → Feed over the workspace. */
  openSettings: () => void;
  /** Opens Settings → Import at the web page rules. */
  openWebPageRules: () => void;
  readerRef: MutableRefObject<EditorAdapter | null>;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  /** The ? list of Feed shortcuts. */
  shortcutsOpen: boolean;
}

const FeedModeContext = createContext<FeedModeValue | null>(null);

/** Null unless Feed is open: the workspace columns then show Feed instead of the library. */
export function useFeedMode() {
  return useContext(FeedModeContext);
}

/**
 * Holds Feed's state for the whole workspace frame while Feed is open.
 * The children never remount when Feed opens or closes; only the context value changes.
 */
export function FeedModeProvider({ children, onOpenNode, onOpenSettings, onOpenWebPageRules }: {
  children: ReactNode;
  onOpenNode: (nodeId: string) => void;
  onOpenSettings: () => void;
  onOpenWebPageRules: () => void;
}) {
  const open = useFeedViewOpen();
  const [value, setValue] = useState<FeedModeValue | null>(null);
  const onOpenNodeRef = useRef(onOpenNode);
  onOpenNodeRef.current = onOpenNode;
  const onOpenSettingsRef = useRef(onOpenSettings);
  onOpenSettingsRef.current = onOpenSettings;
  const openSettings = useCallback(() => onOpenSettingsRef.current(), []);
  const onOpenWebPageRulesRef = useRef(onOpenWebPageRules);
  onOpenWebPageRulesRef.current = onOpenWebPageRules;
  const openWebPageRules = useCallback(() => onOpenWebPageRulesRef.current(), []);
  const openNode = useCallback((nodeId: string) => {
    closeFeedView();
    onOpenNodeRef.current(nodeId);
  }, []);
  return (
    <FeedModeContext.Provider value={open ? value : null}>
      {open ? <FeedModeState onOpenNode={openNode} onValue={setValue} openSettings={openSettings} openWebPageRules={openWebPageRules} /> : null}
      {children}
    </FeedModeContext.Provider>
  );
}

const FeedModeState = memo(function FeedModeState({ onOpenNode, onValue, openSettings, openWebPageRules }: {
  onOpenNode: (nodeId: string) => void;
  onValue: (value: FeedModeValue | null) => void;
  openSettings: () => void;
  openWebPageRules: () => void;
}) {
  const { t } = useLocalization();
  const model = useFeedViewModel(t, { remember: true });
  const commands = useFeedArticleCommands(t, onOpenNode);
  const current = useFeedArticle(model.currentId);
  const [searchOpen, setSearchOpen] = useState(false);
  const readerRef = useRef<EditorAdapter | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  useFeedModeShortcuts({ commands, current, model, searchOpen, setSearchOpen, setShortcutsOpen, shortcutsOpen });
  const value = useMemo<FeedModeValue>(
    () => ({ commands, current, model, openSettings, openWebPageRules, readerRef, searchOpen, setSearchOpen, shortcutsOpen }),
    // `model` is a fresh object each render; depend on its fields so the value changes only with them.
    [commands, current, openSettings, openWebPageRules, searchOpen, shortcutsOpen, ...Object.values(model)]
  );
  useLayoutEffect(() => {
    onValue(value);
  }, [onValue, value]);
  useLayoutEffect(() => () => onValue(null), [onValue]);
  return null;
});

function useFeedModeShortcuts({ commands, current, model, searchOpen, setSearchOpen, setShortcutsOpen, shortcutsOpen }: {
  commands: FeedArticleCommands;
  current: FeedItemWithLibraryMatch | null;
  model: FeedViewModel;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
}) {
  const shortcutMap = useCommandShortcutMap();
  const managing = useFeedManaging();
  const unreadCounts = useFeedUnreadCounts();
  useEffect(() => {
    const dismiss = () => {
      if (shortcutsOpen) setShortcutsOpen(false);
      else if (searchOpen) {
        model.setQuery('');
        setSearchOpen(false);
        focusFeedItemList();
      } else return false;
      return true;
    };
    const turnPage = (direction: 'down' | 'up', repeat: boolean) => turnFeedPage({
      currentId: model.currentId, direction, reader: getActiveFeedReaderAdapter(), repeat, shownId: current?.id ?? null, step: model.step
    });
    const stepSource = (delta: 1 | -1) => {
      const scope = findAdjacentFeedScope({
        collapsedGroups: getFeedSessionCollapsedGroups(), delta, groupName: model.groupName, remoteSources: model.remoteSources,
        sourceId: model.sourceId, subscriptions: model.subscriptions, unreadCounts: model.filter === 'unread' ? unreadCounts : null
      });
      if (!scope) return;
      // Passing a feed on the way to another must not mark any of its posts read: J opens the first one.
      model.select(null);
      if (scope.groupName) model.setGroupName(scope.groupName);
      else model.setSourceId(scope.sourceId);
    };
    const onKeyDown = (event: KeyboardEvent) => handleFeedViewShortcut(event, {
      allPosts: model.openAllFeeds,
      dismiss,
      focusSearch: () => setSearchOpen(true),
      // The toolbar button exists only while fetching can change the post, and is disabled while it runs.
      fetchFullText: () => document.querySelector<HTMLButtonElement>('[data-feed-article] [data-testid="feed-fetch-full-text"]')?.click(),
      markAllRead: () => void model.markAllRead(),
      markBelowRead: () => void model.markBelowRead(),
      next: () => model.step(1),
      nextSource: () => stepSource(1),
      openOriginal: () => current && commands.openOriginal(current),
      pageDown: (repeat) => !managing && turnPage('down', repeat),
      pageUp: () => !managing && turnPage('up', false),
      previous: () => model.step(-1),
      previousSource: () => stepSource(-1),
      refresh: () => { if (!model.busy) void model.refresh(); },
      save: () => current && void commands.save(current),
      toggleRead: () => current && void commands.setRead(current.id, !current.isRead),
      toggleShortcuts: () => setShortcutsOpen(!shortcutsOpen),
      toggleUnreadOnly: () => model.setFilter(model.filter === 'unread' ? 'all' : 'unread')
    }, shortcutMap);
    return onWindowKeydownCapture(onKeyDown);
  }, [commands, current, managing, model, searchOpen, setSearchOpen, setShortcutsOpen, shortcutMap, shortcutsOpen, unreadCounts]);
}
