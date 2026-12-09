import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { FeedLibrarySaveError } from '../../lib/core/feed/feedLibrarySave';
import type { FeedItem, FeedItemFilter, FeedItemSummary } from '../../lib/core/feed/feedStore';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../shared/localization/translations';
import {
  markAllCompanionFeedItemsRead,
  saveCompanionFeedItem,
  setCompanionFeedItemState,
  type FeedPhoneSource
} from '../shared/platform/companionFeed';
import { AppButton, AppEmptyState } from '../shared/ui';
import { FeedSourceAvatar } from '../shared/ui/feed/FeedSourceAvatar';

import { COMPANION_ANDROID_BACK_EVENT } from './companionAndroidBackEvent';
import { FeedItemGroups } from './CompanionFeedItemGroups';
import { FeedTopicReader, useFeedTopicArticle, type CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';
import { UnsavedFeedReader } from './CompanionFeedUnsavedReader';
import { useCompanionFeedItem, useCompanionFeedItems, useCompanionFeedSources } from './useCompanionFeed';

type FeedScope = { sourceId?: string; title: string };
/** The list's filter and search outlive a visit to one of its posts; the post just read stays listed. */
type FeedListState = { filter: FeedItemFilter; keepId: string | null; query: string };
const INITIAL_LIST: FeedListState = { filter: 'unread', keepId: null, query: '' };
type FeedPage = { kind: 'sources' } | { kind: 'items'; scope: FeedScope } | { itemId: string; kind: 'article'; scope: FeedScope };

const FILTERS: { key: TranslationKey; value: FeedItemFilter }[] = [
  { key: 'desktop.feed.filter.unread', value: 'unread' },
  { key: 'desktop.feed.filter.all', value: 'all' },
  { key: 'desktop.feed.filter.saved', value: 'saved' },
  { key: 'desktop.feed.filter.ignored', value: 'ignored' }
];

const rowClassName = 'flex min-h-16 w-full min-w-0 items-center gap-2.5 border-b border-companion-divider bg-transparent py-3 text-left '
  + 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-companion-accent';

/** The directory root's Feed row and the Feed page it opens over the directory. */
export function useCompanionDirectoryFeed(onSelectNode: (nodeId: string) => void, workspaceSync: CompanionFeedWorkspaceSync | null = null) {
  const [open, setOpen] = useState(false);
  return {
    entry: <CompanionFeedEntry onOpen={() => setOpen(true)} />,
    page: open ? <CompanionFeedContent onClose={() => setOpen(false)} workspaceSync={workspaceSync}
      onOpenTopic={(nodeId) => { setOpen(false); onSelectNode(nodeId); }} /> : null
  };
}

/** The Feed row at the top of the directory root; opens the Feed page over the directory. */
function CompanionFeedEntry(props: { onOpen(): void }) {
  const t = useTranslation();
  return <button type="button" className={`${rowClassName} mb-4`} data-testid="companion-feed-entry" onClick={props.onOpen}>
    <span className="min-w-0 flex-1 truncate text-[15.5px] font-medium leading-5 text-foreground/90">{t('desktop.feed.title')}</span>
    <ChevronRight className="h-4 w-4 shrink-0 text-companion-text-tertiary" />
  </button>;
}

/**
 * Feed on the phones: subscriptions, their posts and the reader. Phones receive posts by
 * sync and never fetch, so there is nothing to add or refresh here.
 */
function CompanionFeedContent(props: { onClose(): void; onOpenTopic(nodeId: string): void; workspaceSync: CompanionFeedWorkspaceSync | null }) {
  const [page, setPage] = useState<FeedPage>({ kind: 'sources' });
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<FeedListState>(INITIAL_LIST);
  const back = () => {
    if (page.kind === 'article') setPage({ kind: 'items', scope: page.scope });
    else if (page.kind === 'items') setPage({ kind: 'sources' });
    else props.onClose();
    setRevision((value) => value + 1);
  };
  const changed = useCallback(() => setRevision((value) => value + 1), []);
  useFeedListAndroidBack(page.kind !== 'article', back);
  if (page.kind === 'article') {
    return <FeedArticle itemId={page.itemId} revision={revision} onChanged={changed} onExit={back}
      onOpenTopic={props.onOpenTopic} workspaceSync={props.workspaceSync} />;
  }
  return <FeedPageFrame onBack={back} title={page.kind === 'items' ? page.scope.title : null}>
    {page.kind === 'sources'
      ? <FeedSources revision={revision} onOpen={(scope) => { setList(INITIAL_LIST); setPage({ kind: 'items', scope }); }} />
      : <FeedItems scope={page.scope} revision={revision} onChanged={changed} list={list} onChangeList={setList}
        onOpen={(itemId) => { setList((value) => ({ ...value, keepId: itemId })); setPage({ itemId, kind: 'article', scope: page.scope }); }} />}
  </FeedPageFrame>;
}

/** The hardware back button steps back through the Feed pages; the reader handles its own. */
function useFeedListAndroidBack(enabled: boolean, back: () => void) {
  useEffect(() => {
    if (!enabled) return undefined;
    const handle = (event: Event) => { event.preventDefault(); back(); };
    document.addEventListener(COMPANION_ANDROID_BACK_EVENT, handle);
    return () => document.removeEventListener(COMPANION_ANDROID_BACK_EVENT, handle);
  });
}

function FeedPageFrame(props: { children: ReactNode; onBack(): void; title: string | null }) {
  const t = useTranslation();
  return <section className="fixed inset-0 z-surface-raised flex flex-col bg-companion-base"
    data-testid="companion-feed" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
    <header className="grid min-h-12 shrink-0 grid-cols-[44px_1fr_44px] items-center px-2">
      <button type="button" aria-label={t('companion.back')} onClick={props.onBack}
        className="flex h-11 w-11 items-center justify-center text-foreground/80">
        <ChevronLeft className="h-5 w-5" />
      </button>
      <h1 className="truncate text-center text-[16px] font-normal text-foreground">{props.title ?? t('desktop.feed.title')}</h1>
    </header>
    {/* The bottom navigation stays over the page, as on every directory page. */}
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-24">{props.children}</div>
  </section>;
}

function FeedSources(props: { onOpen(scope: FeedScope): void; revision: number }) {
  const t = useTranslation();
  const sources = useCompanionFeedSources(props.revision);
  if (!sources) return null;
  if (sources.length === 0) {
    return <AppEmptyState className="min-h-[50vh] px-4 text-companion-text-secondary" description="" surface="floating"
      title={t('desktop.feed.noSyncedSubscriptions')} />;
  }
  const total = sources.reduce((sum, source) => sum + source.unreadCount, 0);
  return <ul>
    <li><FeedSourceRow count={total} subtitle={null} title={t('desktop.feed.allPosts')}
      onOpen={() => props.onOpen({ title: t('desktop.feed.allPosts') })} /></li>
    {sources.map((source) => <li key={source.id}>
      <FeedSourceRow avatar={<FeedSourceAvatar feedUrl={source.id} iconData={source.iconData} size={22} title={source.title} />} count={source.unreadCount} subtitle={sourceSubtitle(source, t)} title={source.title}
        onOpen={() => props.onOpen({ sourceId: source.id, title: source.title })} />
    </li>)}
  </ul>;
}

function sourceSubtitle(source: FeedPhoneSource, t: ReturnType<typeof useTranslation>) {
  if (source.fetcherGone) return t('desktop.feed.fetcherGoneShort');
  return source.groupName;
}

function FeedSourceRow(props: { avatar?: ReactNode; count: number; onOpen(): void; subtitle: string | null; title: string }) {
  return <button type="button" className={rowClassName} onClick={props.onOpen}>
    {props.avatar ? <span className="shrink-0">{props.avatar}</span> : null}
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15.5px] font-medium leading-5 text-foreground/90">{props.title}</span>
      {props.subtitle ? <span className="mt-1 block truncate text-[13px] leading-[18px] text-companion-text-tertiary">{props.subtitle}</span> : null}
    </span>
    {props.count > 0 ? <span className="shrink-0 text-[13px] font-medium text-companion-text-tertiary">{props.count}</span> : null}
    <ChevronRight className="h-4 w-4 shrink-0 text-companion-text-tertiary" />
  </button>;
}

function FeedItems(props: {
  list: FeedListState; onChangeList(list: FeedListState): void; onChanged(): void; onOpen(itemId: string): void; revision: number; scope: FeedScope;
}) {
  const t = useTranslation();
  const { filter, keepId, query } = props.list;
  const setFilter = (value: FeedItemFilter) => props.onChangeList({ filter: value, keepId: null, query });
  const setQuery = (value: string) => props.onChangeList({ filter, keepId: null, query: value });
  const [notice, setNotice] = useState<{ ids: string[] } | null>(null);
  const listQuery = useMemo(() => ({
    filter, query, ...(props.scope.sourceId ? { sourceId: props.scope.sourceId } : {}), ...(keepId ? { keepIds: [keepId] } : {})
  }), [filter, keepId, props.scope.sourceId, query]);
  const items = useCompanionFeedItems(listQuery, props.revision);
  const markAll = async () => {
    const ids = await markAllCompanionFeedItemsRead({ filter, query, ...(props.scope.sourceId ? { sourceId: props.scope.sourceId } : {}) });
    setNotice({ ids });
    props.onChanged();
  };
  const undo = async () => {
    if (notice) await setCompanionFeedItemState('read', notice.ids, false);
    setNotice(null);
    props.onChanged();
  };
  return <>
    <div className="flex gap-1 pb-2" role="radiogroup" aria-label={t('desktop.feed.filter.label')}>
      {FILTERS.map((option) => <button key={option.value} type="button" role="radio" aria-checked={filter === option.value}
        className={`min-h-11 flex-1 rounded-md text-[14px] ${filter === option.value ? 'font-semibold text-companion-accent' : 'text-companion-text-secondary'}`}
        onClick={() => setFilter(option.value)}>{t(option.key)}</button>)}
    </div>
    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
      aria-label={t('desktop.feed.search')} placeholder={t('desktop.feed.search')}
      className="mb-2 min-h-11 w-full border-b border-companion-divider bg-transparent text-[15px] outline-none placeholder:text-companion-text-tertiary" />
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
  return <button type="button" className={`${rowClassName} items-start`} data-testid={`companion-feed-item-${props.item.id}`}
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

function FeedArticle(props: {
  itemId: string; onChanged(): void; onExit(): void; onOpenTopic(nodeId: string): void; revision: number; workspaceSync: CompanionFeedWorkspaceSync | null;
}) {
  const t = useTranslation();
  const item = useCompanionFeedItem(props.itemId, props.revision);
  const { itemId, onChanged } = props;
  // A saved post reads as its library Topic, so its annotations show and can be made here; until that Topic
  // is loaded the post's own text stays on screen.
  const topic = useFeedTopicArticle(props.workspaceSync, item?.libraryState === 'saved' ? item.topicNodeId : null);
  // Opening a post reads it, as on the desktop.
  useEffect(() => {
    void setCompanionFeedItemState('read', [itemId], true).then((changed) => { if (changed.length > 0) onChanged(); });
  }, [itemId, onChanged]);
  if (!item) {
    return <FeedPageFrame onBack={props.onExit} title={null}>
      <p role="status" className="py-6 text-companion-text-secondary">
        {t(item === null ? 'companion.search.unavailable' : 'companion.search.loading')}
      </p>
    </FeedPageFrame>;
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
      // Phones never fetch: a summary-only post is saved as it is, and the full text is the fetching computer's to fetch.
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
