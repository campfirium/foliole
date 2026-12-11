import { useEffect, useMemo, useState } from 'react';

import { FeedLibrarySaveError } from '../../lib/core/feed/feedLibrarySave';
import type { FeedItem, FeedItemFilter, FeedItemSummary } from '../../lib/core/feed/feedStore';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../shared/localization/translations';
import {
  markAllCompanionFeedItemsRead,
  saveCompanionFeedItem,
  setCompanionFeedItemState
} from '../shared/platform/companion/runtime/companionFeed';
import { openExternalUrl } from '../shared/platform/runtimeExternalNavigation';
import { AppButton, AppEmptyState } from '../shared/ui';

import { FeedItemGroups } from './CompanionFeedItemGroups';
import { FeedTopicReader, useFeedTopicArticle, type CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';
import { UnsavedFeedReader } from './CompanionFeedUnsavedReader';
import { useCompanionFeedItem, useCompanionFeedItems } from './useCompanionFeed';

export type CompanionFeedScope = { sourceId?: string; title: string };
/** The list's filter and search outlive a visit to one of its posts; the post just read stays listed. */
export type CompanionFeedListState = { filter: FeedItemFilter; keepId: string | null; query: string };
export const INITIAL_FEED_LIST: CompanionFeedListState = { filter: 'unread', keepId: null, query: '' };

const FILTERS: { key: TranslationKey; value: FeedItemFilter }[] = [
  { key: 'desktop.feed.filter.unread', value: 'unread' },
  { key: 'desktop.feed.filter.all', value: 'all' },
  { key: 'desktop.feed.filter.saved', value: 'saved' },
  { key: 'desktop.feed.filter.ignored', value: 'ignored' }
];

export const companionFeedRowClassName = 'flex min-h-16 w-full min-w-0 items-center gap-2.5 border-b border-companion-divider bg-transparent py-3 text-left '
  + 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-companion-accent';

export function CompanionFeedItemsView(props: {
  list: CompanionFeedListState;
  onChangeList(list: CompanionFeedListState): void;
  onChanged(): void;
  onOpen(itemId: string): void;
  revision: number;
  scope: CompanionFeedScope;
  showSearchBar?: boolean;
}) {
  const t = useTranslation();
  const showSearchBar = props.showSearchBar !== false;
  const { filter, keepId, query } = props.list;
  const effectiveQuery = showSearchBar ? query : '';
  const setFilter = (value: FeedItemFilter) => props.onChangeList({ filter: value, keepId: null, query });
  const setQuery = (value: string) => props.onChangeList({ filter, keepId: null, query: value });
  const [notice, setNotice] = useState<{ ids: string[] } | null>(null);
  const listQuery = useMemo(() => ({
    filter, query: effectiveQuery, ...(props.scope.sourceId ? { sourceId: props.scope.sourceId } : {}), ...(keepId ? { keepIds: [keepId] } : {})
  }), [effectiveQuery, filter, keepId, props.scope.sourceId]);
  const items = useCompanionFeedItems(listQuery, props.revision);
  const markAll = async () => {
    const ids = await markAllCompanionFeedItemsRead({
      filter, query: effectiveQuery, ...(props.scope.sourceId ? { sourceId: props.scope.sourceId } : {})
    });
    setNotice({ ids });
    props.onChanged();
  };
  const undo = async () => {
    if (notice) await setCompanionFeedItemState('read', notice.ids, false);
    setNotice(null);
    props.onChanged();
  };
  return <>
    {showSearchBar ? <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
      aria-label={t('desktop.feed.search')} placeholder={t('desktop.feed.search')}
      data-testid="companion-feed-search-input"
      className="mb-2 min-h-11 w-full border-b border-companion-divider bg-transparent text-[15px] outline-none placeholder:text-companion-text-tertiary" /> : null}
    <div className="flex gap-1 pb-2" role="radiogroup" aria-label={t('desktop.feed.filter.label')}>
      {FILTERS.map((option) => <button key={option.value} type="button" role="radio" aria-checked={filter === option.value}
        className={`min-h-11 flex-1 rounded-md text-[14px] ${filter === option.value ? 'font-semibold text-companion-accent' : 'text-companion-text-secondary'}`}
        onClick={() => setFilter(option.value)}>{t(option.key)}</button>)}
    </div>
    {notice ? <p role="status" className="flex items-center justify-between gap-2 py-2 text-[13px] text-companion-text-secondary">
      {t('desktop.feed.markedAllRead', { count: notice.ids.length })}
      {notice.ids.length > 0 ? <AppButton variant="ghost" onClick={() => void undo()}>{t('desktop.feed.undo')}</AppButton> : null}
    </p> : null}
    {items?.some((item) => !item.isRead) ? <AppButton className="-ml-3 mb-1 min-h-11" variant="ghost" onClick={() => void markAll()}>
      {t('desktop.feed.markAllRead')}
    </AppButton> : null}
    {items && items.length === 0 ? <AppEmptyState className="min-h-[40vh] px-4 text-companion-text-secondary" description=""
      surface="floating" title={t('desktop.feed.empty')} /> : null}
    <FeedItemGroups items={items ?? []} renderRow={(item) => <FeedItemRow item={item} onOpen={() => props.onOpen(item.id)} />} />
  </>;
}

function FeedItemRow(props: { item: FeedItemSummary; onOpen(): void }) {
  const meta = props.item.siteName;
  return <button type="button" className={`${companionFeedRowClassName} items-start`} data-testid={`companion-feed-item-${props.item.id}`}
    onClick={props.onOpen}>
    {/* The dot's slot is always reserved, so a post turning read or unread moves nothing. */}
    <span aria-hidden="true" data-testid={props.item.isRead ? undefined : 'companion-feed-unread-dot'}
      className={`mt-[7px] size-1.5 shrink-0 rounded-full ${props.item.isRead ? 'bg-transparent' : 'bg-companion-accent'}`} />
    <span className="min-w-0 flex-1">
      <span className={`line-clamp-2 text-[15.5px] leading-5 ${props.item.isRead ? 'font-normal text-companion-text-secondary' : 'font-medium text-foreground/90'}`}>
        {props.item.title}
      </span>
      {props.item.summary ? <span className="mt-1 line-clamp-2 text-[13px] leading-[18px] text-companion-text-secondary">{props.item.summary}</span> : null}
      {meta ? <span className="mt-1 block truncate text-[12.5px] leading-[18px] text-companion-text-tertiary">{meta}</span> : null}
    </span>
  </button>;
}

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
    void setCompanionFeedItemState('read', [itemId], true).then((changed) => { if (changed.length > 0) onChanged(); });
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
        onClick={() => void run(() => setCompanionFeedItemState('read', [props.item.id], !props.item.isRead))}>
        {t(props.item.isRead ? 'desktop.feed.markUnread' : 'desktop.feed.markRead')}
      </AppButton>
      <AppButton className="min-h-11" disabled={busy} variant="ghost"
        onClick={() => void run(() => setCompanionFeedItemState('ignored', [props.item.id], !props.item.isIgnored))}>
        {t(props.item.isIgnored ? 'desktop.feed.unignore' : 'desktop.feed.ignore')}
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
