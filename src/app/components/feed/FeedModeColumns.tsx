import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { FEED_FOLDER_WIDTH_DEFAULT } from '../../../features/settings/model/sidebarLayoutPreference';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { loadFeedDualListWidthPreference, saveFeedDualListWidthPreference } from '../../../store/workspaceLayoutPrefs';
import { WorkspaceCollectionSurface } from '../WorkspaceCollectionSurface';

import { FeedItemList } from './FeedListParts';
import { FeedManagementPage } from './FeedManagementPage';
import { type FeedModeValue, useFeedMode } from './FeedModeContext';
import { FeedModeDocument } from './FeedModeDocument';
import { FeedListHeader, FeedTreeHeader } from './FeedModeHeaders';
import { FeedShortcutsOverlay } from './FeedShortcutsOverlay';
import { collectFeedCollapsibleGroupKeys, FeedSubscriptionColumn } from './FeedSubscriptionColumn';
import { FEED_SUBSCRIPTION_ADDRESS_ID } from './FeedSubscriptionForm';
import { getFeedSessionCollapsedGroups, setFeedSessionCollapsedGroups } from './feedViewSession';
import { closeFeedManagement, openFeedManagement, setActiveFeedReaderAdapter, useFeedManaging, useWhatsNewViewOpen } from './feedViewStore';

const FEED_DUAL_LIST_WIDTH = { load: () => loadFeedDualListWidthPreference(FEED_FOLDER_WIDTH_DEFAULT), save: saveFeedDualListWidthPreference };

/**
 * Shows Feed or What's New in one workspace column while it is open. The library content stays mounted
 * underneath, inert and hidden from assistive tech, so its Topic and editor survive untouched.
 */
export function FeedModeSwap({ children, layer, whatsNewLayer }: {
  children: ReactNode;
  layer: (feed: FeedModeValue) => ReactNode;
  whatsNewLayer: ReactNode;
}) {
  const feed = useFeedMode();
  const whatsNewOpen = useWhatsNewViewOpen();
  const shown = feed ? layer(feed) : whatsNewOpen ? whatsNewLayer : null;
  return (
    <>
      <div
        aria-hidden={shown ? true : undefined}
        className={shown ? 'contents invisible' : 'contents'}
        inert={Boolean(shown)}
      >
        {children}
      </div>
      {shown ? <div className="absolute inset-0 z-local-raised flex min-h-0 min-w-0 overflow-hidden" data-feed-mode-layer="">{shown}</div> : null}
    </>
  );
}

/** Folder column: the Feed tree. List column: the posts. Each under the frame's own header row. */
export function FeedListColumns({ feed }: { feed: FeedModeValue }) {
  const [collapsedGroups, setCollapsedGroupsState] = useState<ReadonlySet<string>>(getFeedSessionCollapsedGroups);
  const setCollapsedGroups = (update: ReadonlySet<string> | ((previous: ReadonlySet<string>) => ReadonlySet<string>)) =>
    setCollapsedGroupsState((previous) => {
      const next = typeof update === 'function' ? update(previous) : update;
      setFeedSessionCollapsedGroups(next);
      return next;
    });
  const groupKeys = useMemo(() => collectFeedCollapsibleGroupKeys(feed.model.subscriptions), [feed.model.subscriptions]);
  const hasCollapsedGroups = groupKeys.some((key) => collapsedGroups.has(key));
  const toggleGroup = (key: string) => setCollapsedGroups((previous) => {
    const next = new Set(previous);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const toggleAllGroups = () => setCollapsedGroups(hasCollapsedGroups ? new Set() : new Set(groupKeys));
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden text-foreground" data-testid="feed-view">
      <WorkspaceCollectionSurface
        widthPreference={FEED_DUAL_LIST_WIDTH}
        folderColumn={(
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <FeedTreeHeader
              hasCollapsedGroups={hasCollapsedGroups}
              hasCollapsibleGroups={groupKeys.length > 0}
              onAdd={() => {
                openFeedManagement();
                document.getElementById(FEED_SUBSCRIPTION_ADDRESS_ID)?.focus();
              }}
              onToggleAllGroups={toggleAllGroups}
            />
            <FeedSubscriptionColumn
              collapsedGroups={collapsedGroups}
              model={feed.model}
              onToggleGroup={toggleGroup}
            />
          </div>
        )}
        contentColumn={(
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <FeedListHeader feed={feed} />
            <FeedItemList activeId={feed.model.currentId} hasMore={feed.model.hasMore} items={feed.model.items}
              loaded={feed.model.itemsLoaded} onLoadMore={feed.model.loadMore} onSelect={feed.model.select} showSource={feed.model.sourceId === null} />
          </div>
        )}
      />
    </div>
  );
}

/** Document column: the open post. */
export function FeedDocumentColumn({
  feed,
  showDocumentOutline
}: {
  feed: FeedModeValue;
  showDocumentOutline?: boolean;
}) {
  const { t } = useLocalization();
  const { commands, current, model } = feed;
  const managing = useFeedManaging();
  useCloseManagementOnSelect(managing, model.currentId);
  // Keyed on presence, not identity: re-reading the same post (e.g. after it is marked read) keeps its editor, which reports itself only once.
  const hasCurrent = current !== null;
  useEffect(() => {
    if (managing || !hasCurrent) setActiveFeedReaderAdapter(null);
  }, [hasCurrent, managing]);
  useEffect(() => () => setActiveFeedReaderAdapter(null), []);
  return (
    <section aria-label={t('desktop.feed.title')} className="workspace-region-main-document relative flex min-h-0 min-w-0 flex-1 flex-col" data-feed-document="">
      {managing ? (
        <FeedManagementPage onClose={closeFeedManagement} onOpenSettings={feed.openSettings} onOpenWebPageRules={feed.openWebPageRules} />
      ) : current ? (
        <FeedModeDocument
          item={current}
          onEditorReady={(adapter) => {
            feed.readerRef.current = adapter;
            setActiveFeedReaderAdapter(adapter);
          }}
          onOpenNode={commands.openNode}
          onOpenOriginal={() => commands.openOriginal(current)}
          onSave={() => void commands.save(current)}
          onSelect={model.select}
          onToggleRead={() => void commands.setRead(current.id, !current.isRead)}
          {...(showDocumentOutline === undefined ? {} : { showDocumentOutline })}
        />
      ) : (
        <p className="flex h-full items-center justify-center text-ui-md text-foreground/45">{t('desktop.feed.selectPost')}</p>
      )}
      {feed.shortcutsOpen ? <FeedShortcutsOverlay /> : null}
    </section>
  );
}

/** Picking another post in the list leaves the management page for the reader. */
function useCloseManagementOnSelect(managing: boolean, currentId: string | null) {
  const openedWith = useRef<string | null>(null);
  useEffect(() => {
    if (!managing) return;
    openedWith.current = currentId;
    // Only the id it opened with is remembered; a later change is the user's pick.
  }, [managing]);
  useEffect(() => {
    if (managing && currentId !== openedWith.current) closeFeedManagement();
  }, [currentId, managing]);
}
