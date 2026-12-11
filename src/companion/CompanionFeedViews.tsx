import { useEffect, useState } from 'react';

import { FeedLibrarySaveError } from '../../lib/core/feed/feedLibrarySave';
import type { FeedItem, FeedItemFilter } from '../../lib/core/feed/feedStore';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { saveCompanionFeedItem, setCompanionFeedItemsRead } from '../shared/platform/companion/runtime/companionFeed';
import { openExternalUrl } from '../shared/platform/runtimeExternalNavigation';
import { AppButton } from '../shared/ui';

import { FeedTopicReader, useFeedTopicArticle, type CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';
import { UnsavedFeedReader } from './CompanionFeedUnsavedReader';
import { useCompanionFeedItem } from './useCompanionFeed';

export type CompanionFeedScope = { groupName?: string; sourceId?: string; title: string };
/** The list's filter and search outlive a visit to one of its posts; the post just read stays listed. */
export type CompanionFeedListState = { filter: FeedItemFilter; keepId: string | null; query: string; searchOpen: boolean };
export const INITIAL_FEED_LIST: CompanionFeedListState = { filter: 'unread', keepId: null, query: '', searchOpen: false };

export const companionFeedRowClassName = 'flex min-h-16 w-full min-w-0 items-center gap-2.5 border-b border-companion-divider bg-transparent py-3 text-left '
  + 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-companion-accent';

export function CompanionFeedArticleView(props: {
  fallbackFrame: (message: string) => React.ReactNode;
  itemId: string;
  onChanged(): void;
  onExit(): void;
  onOpenTopic(nodeId: string): void;
  revision: number;
  workspaceSync: CompanionFeedWorkspaceSync | null;
}) {
  const t = useTranslation();
  const item = useCompanionFeedItem(props.itemId, props.revision);
  const { itemId, onChanged } = props;
  const topic = useFeedTopicArticle(props.workspaceSync, item?.libraryState === 'saved' ? item.topicNodeId : null);
  useEffect(() => {
    void setCompanionFeedItemsRead([itemId], true).then((changed) => { if (changed.length > 0) onChanged(); });
  }, [itemId, onChanged]);
  if (!item) {
    return <>{props.fallbackFrame(t(item === null ? 'companion.search.unavailable' : 'companion.search.loading'))}</>;
  }
  const footer = <FeedArticleActions item={item} onChanged={props.onChanged} onOpenTopic={props.onOpenTopic} />;
  if (topic && props.workspaceSync) {
    return <FeedTopicReader key={topic.nodeId} article={topic} footer={footer} onExit={props.onExit} workspaceSync={props.workspaceSync} />;
  }
  return <UnsavedFeedReader item={item} footer={footer} onChanged={onChanged} onExit={props.onExit} workspaceSync={props.workspaceSync} />;
}

function FeedArticleActions(props: { item: FeedItem; onChanged(): void; onOpenTopic(nodeId: string): void }) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await task();
      props.onChanged();
    } finally {
      setBusy(false);
    }
  };
  const save = () => run(async () => {
    try {
      const result = await saveCompanionFeedItem(props.item.id);
      setMessage(t(result.status === 'restored' ? 'desktop.feed.restoredNotice'
        : result.status !== 'created' ? 'desktop.feed.inLibraryNotice'
          : props.item.contentKind === 'summary' ? 'desktop.feed.fullText.savedSummary' : 'desktop.feed.savedNotice'));
    } catch (error) {
      setMessage(error instanceof FeedLibrarySaveError ? t('desktop.feed.inboxUnavailable')
        : t('desktop.feed.failed', { message: error instanceof Error ? error.message : String(error) }));
    }
  });
  const saved = props.item.libraryState === 'saved';
  return <div className="flex flex-col gap-2 pb-6 pt-4" data-testid="companion-feed-actions">
    <div className="flex flex-wrap gap-2">
      <AppButton className="min-h-11" disabled={busy} variant="ghost"
        onClick={() => void run(() => setCompanionFeedItemsRead([props.item.id], !props.item.isRead))}>
        {t(props.item.isRead ? 'desktop.feed.markUnread' : 'desktop.feed.markRead')}
      </AppButton>
      {props.item.url ? <AppButton className="min-h-11" variant="ghost" onClick={() => void openExternalUrl(props.item.url ?? '')}>
        {t('desktop.feed.openOriginal')}
      </AppButton> : null}
      {saved
        ? <AppButton className="min-h-11" variant="emphasis" onClick={() => props.onOpenTopic(props.item.topicNodeId)}>
          {t('desktop.feed.openInLibrary')}
        </AppButton>
        : <AppButton className="min-h-11" disabled={busy} variant="emphasis" onClick={() => void save()}>
          {t(props.item.libraryState === 'trash' ? 'desktop.feed.restore' : 'desktop.feed.save')}
        </AppButton>}
    </div>
    {message ? <p role="status" className="text-[13px] text-companion-text-secondary">{message}</p> : null}
  </div>;
}
