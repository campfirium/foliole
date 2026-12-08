import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage, useFeedArticle, useFeedArticleCommands } from './feedArticleActions';
import { useFeedSelectionAnnotation } from './feedSelectionAnnotation';
import { handleFeedViewShortcut } from './feedViewShortcuts';
import { closeFeedView, useFeedViewOpen } from './feedViewStore';
import { useFeedViewModel } from './useFeedViewModel';

export type FeedViewModel = ReturnType<typeof useFeedViewModel>;
export type FeedArticleCommands = ReturnType<typeof useFeedArticleCommands>;

/** What every Feed surface in the workspace frame reads while Feed is open. */
export interface FeedModeValue {
  commands: FeedArticleCommands;
  current: FeedItemWithLibraryMatch | null;
  managing: boolean;
  model: FeedViewModel;
  readerRef: MutableRefObject<EditorAdapter | null>;
  searchOpen: boolean;
  setManaging: (managing: boolean) => void;
  setSearchOpen: (open: boolean) => void;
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
export function FeedModeProvider({ children, onOpenNode }: { children: ReactNode; onOpenNode: (nodeId: string) => void }) {
  const open = useFeedViewOpen();
  const [value, setValue] = useState<FeedModeValue | null>(null);
  const onOpenNodeRef = useRef(onOpenNode);
  onOpenNodeRef.current = onOpenNode;
  const openNode = useCallback((nodeId: string) => {
    closeFeedView();
    onOpenNodeRef.current(nodeId);
  }, []);
  return (
    <FeedModeContext.Provider value={open ? value : null}>
      {open ? <FeedModeState onOpenNode={openNode} onValue={setValue} /> : null}
      {children}
    </FeedModeContext.Provider>
  );
}

const FeedModeState = memo(function FeedModeState({ onOpenNode, onValue }: {
  onOpenNode: (nodeId: string) => void;
  onValue: (value: FeedModeValue | null) => void;
}) {
  const { t } = useLocalization();
  const model = useFeedViewModel(t);
  const commands = useFeedArticleCommands(t, onOpenNode);
  const current = useFeedArticle(model.currentId);
  const [searchOpen, setSearchOpen] = useState(false);
  const readerRef = useRef<EditorAdapter | null>(null);
  const [managing, setManaging] = useState(false);
  useFeedSelectionAnnotation({
    adapterRef: readerRef,
    item: current,
    onFailed: (error) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })),
    onOpenNode
  });
  useFeedModeShortcuts(model, commands, current, setSearchOpen, !managing);
  const value = useMemo<FeedModeValue>(
    () => ({ commands, current, managing, model, readerRef, searchOpen, setManaging, setSearchOpen }),
    // `model` is a fresh object each render; depend on its fields so the value changes only with them.
    [commands, current, managing, searchOpen, ...Object.values(model)]
  );
  useLayoutEffect(() => {
    onValue(value);
  }, [onValue, value]);
  useLayoutEffect(() => () => onValue(null), [onValue]);
  return null;
});

function useFeedModeShortcuts(
  model: FeedViewModel,
  commands: FeedArticleCommands,
  current: FeedItemWithLibraryMatch | null,
  setSearchOpen: (open: boolean) => void,
  enabled: boolean
) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => handleFeedViewShortcut(event, {
      focusSearch: () => setSearchOpen(true),
      ignore: () => void model.ignoreCurrent(),
      markAllRead: () => void model.markAllRead(),
      next: () => model.step(1),
      openOriginal: () => current && commands.openOriginal(current),
      previous: () => model.step(-1),
      save: () => current && void commands.save(current),
      toggleRead: () => current && void commands.setFlag('read', current.id, !current.isRead)
    });
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [commands, current, enabled, model, setSearchOpen]);
}
