import { CheckCheck } from 'lucide-react';
import type { ReactNode } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppInput } from '../../../shared/ui';
import { WorkspaceCollectionSurface } from '../WorkspaceCollectionSurface';

import { FeedArticleReader } from './FeedArticleReader';
import { FeedFilterControl, FeedItemList } from './FeedListParts';
import { FeedManagementPanel } from './FeedManagementPanel';
import { type FeedModeValue, useFeedMode } from './FeedModeContext';
import { FeedSubscriptionColumn } from './FeedSubscriptionColumn';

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

/** Folder column: the Feed tree. List column: the posts. */
export function FeedListColumns({ feed }: { feed: FeedModeValue }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden text-foreground" data-testid="feed-view">
      <WorkspaceCollectionSurface
        folderColumn={<FeedSubscriptionColumn managing={feed.managing} model={feed.model} onManagingChange={feed.setManaging} />}
        contentColumn={<FeedPostColumn feed={feed} />}
      />
    </div>
  );
}

function FeedPostColumn({ feed }: { feed: FeedModeValue }) {
  const { t } = useLocalization();
  const { model } = feed;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 px-3 pb-2 pt-2">
        <div className="flex items-center gap-1">
          <AppInput
            aria-label={t('desktop.feed.search')}
            className="flex-1"
            onChange={(event) => model.setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') event.currentTarget.blur();
            }}
            placeholder={t('desktop.feed.search')}
            ref={feed.searchRef}
            type="search"
            value={model.query}
          />
          <AppIconButton icon={<CheckCheck aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.markAllRead')} onClick={() => void model.markAllRead()} />
        </div>
        <FeedFilterControl onChange={model.setFilter} value={model.filter} />
      </div>
      <FeedItemList activeId={model.currentId} items={model.items} onSelect={model.select} />
    </div>
  );
}

/** Document column: the open post, or subscription management. */
export function FeedDocumentColumn({ feed }: { feed: FeedModeValue }) {
  const { t } = useLocalization();
  const { commands, current, model } = feed;
  return (
    <section aria-label={t('desktop.feed.title')} className="workspace-region-main-document flex min-h-0 min-w-0 flex-1 flex-col" data-feed-document="">
      {feed.managing ? (
        <FeedManagementPanel remoteSources={model.remoteSources} subscriptions={model.subscriptions} />
      ) : current ? (
        <FeedArticleReader
          item={current}
          onEditorReady={(adapter) => { feed.readerRef.current = adapter; }}
          onOpenOriginal={() => commands.openOriginal(current)}
          onSave={() => void commands.save(current)}
          onToggleIgnored={() => current.isIgnored ? void commands.setFlag('ignored', current.id, false) : void model.ignoreCurrent()}
          onToggleRead={() => void commands.setFlag('read', current.id, !current.isRead)}
        />
      ) : (
        <p className="flex h-full items-center justify-center text-ui-sm text-foreground/45">{t('desktop.feed.selectPost')}</p>
      )}
    </section>
  );
}
