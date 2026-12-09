import { type ReactNode, useMemo, useState } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { loadFeedDualListWidthPreference, saveFeedDualListWidthPreference } from '../../../store/workspaceLayoutPrefs';
import { WorkspaceCollectionSurface } from '../WorkspaceCollectionSurface';

import { FeedAddSubscriptionPalette } from './FeedAddSubscriptionPalette';
import { FeedItemList } from './FeedListParts';
import { type FeedModeValue, useFeedMode } from './FeedModeContext';
import { FeedModeDocument } from './FeedModeDocument';
import { FeedListHeader, FeedTreeHeader } from './FeedModeHeaders';
import { collectFeedCollapsibleGroupKeys, FeedSubscriptionColumn } from './FeedSubscriptionColumn';
import { getFeedSessionCollapsedGroups, setFeedSessionCollapsedGroups } from './feedViewSession';

const FEED_DUAL_LIST_WIDTH = { load: loadFeedDualListWidthPreference, save: saveFeedDualListWidthPreference };

/**
 * Shows Feed in one workspace column while Feed is open. The library content stays mounted
 * underneath, inert and hidden from assistive tech, so its Topic and editor survive untouched.
 */
export function FeedModeSwap({ children, layer }: { children: ReactNode; layer: (feed: FeedModeValue) => ReactNode }) {
  const feed = useFeedMode();
  return (
    <>
      <div
        aria-hidden={feed ? true : undefined}
        className="contents"
        inert={Boolean(feed)}
      >
        {children}
      </div>
      {feed ? <div className="absolute inset-0 z-10 flex min-h-0 min-w-0 overflow-hidden" data-feed-mode-layer="">{layer(feed)}</div> : null}
    </>
  );
}

/** Folder column: the Feed tree. List column: the posts. Each under the frame's own header row. */
export function FeedListColumns({ feed }: { feed: FeedModeValue }) {
  const [adding, setAdding] = useState(false);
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
  const openSettings = () => { setAdding(false); feed.openSettings(); };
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
              onAdd={() => setAdding(true)}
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
            <FeedItemList activeId={feed.model.currentId} items={feed.model.items} onSelect={feed.model.select} showSource={feed.model.sourceId === null} />
          </div>
        )}
      />
      {adding ? (
        <FeedAddSubscriptionPalette
          busy={feed.model.busy}
          onAdd={(url) => void feed.model.addSubscription(url).then((added) => { if (added) setAdding(false); })}
          onClose={() => setAdding(false)}
          onImportOpml={openSettings}
          onOpenSettings={openSettings}
        />
      ) : null}
    </div>
  );
}

/** Document column: the open post. */
export function FeedDocumentColumn({ feed }: { feed: FeedModeValue }) {
  const { t } = useLocalization();
  const { commands, current, model } = feed;
  return (
    <section aria-label={t('desktop.feed.title')} className="workspace-region-main-document flex min-h-0 min-w-0 flex-1 flex-col" data-feed-document="">
      {current ? (
        <FeedModeDocument
          item={current}
          onEditorReady={(adapter) => { feed.readerRef.current = adapter; }}
          onOpenNode={commands.openNode}
          onOpenOriginal={() => commands.openOriginal(current)}
          onSave={() => void commands.save(current)}
          onSelect={model.select}
          onToggleIgnored={() => void commands.setFlag('ignored', current.id, !current.isIgnored)}
          onToggleRead={() => void commands.setFlag('read', current.id, !current.isRead)}
        />
      ) : (
        <p className="flex h-full items-center justify-center text-ui-md text-foreground/45">{t('desktop.feed.selectPost')}</p>
      )}
    </section>
  );
}
