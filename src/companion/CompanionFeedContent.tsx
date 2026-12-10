import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { FeedPhoneSource } from '../shared/platform/companion/runtime/companionFeed';
import { useCompanionNavPreferences } from '../shared/platform/companion/settings/companionNavPreferencesStore';
import { AppEmptyState } from '../shared/ui';
import { FeedSourceAvatar } from '../shared/ui/feed/FeedSourceAvatar';

import { COMPANION_ANDROID_BACK_EVENT } from './companionAndroidBackEvent';
import type { CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';
import {
  CompanionFeedArticleView,
  CompanionFeedItemsView,
  companionFeedRowClassName,
  INITIAL_FEED_LIST,
  type CompanionFeedListState,
  type CompanionFeedScope
} from './CompanionFeedViews';
import { useCompanionFeedSources } from './useCompanionFeed';

type FeedPage =
  | { kind: 'sources' }
  | { kind: 'items'; scope: CompanionFeedScope }
  | { itemId: string; kind: 'article'; scope: CompanionFeedScope };

/** The directory root's Feed row (subscriptions tree) and the Feed page it opens over the directory. */
export function useCompanionDirectoryFeed(onSelectNode: (nodeId: string) => void, workspaceSync: CompanionFeedWorkspaceSync | null = null) {
  const { feedEnabled } = useCompanionNavPreferences();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!feedEnabled && open) setOpen(false);
  }, [feedEnabled, open]);
  if (!feedEnabled) return { entry: null, page: null };
  return {
    entry: <CompanionFeedEntry onOpen={() => setOpen(true)} />,
    page: open ? <CompanionFeedContent onClose={() => setOpen(false)} workspaceSync={workspaceSync}
      onOpenTopic={(nodeId) => { setOpen(false); onSelectNode(nodeId); }} /> : null
  };
}

/** The bottom Feed tab: flat stream of all posts, mirroring Browse vs Directory. */
export function CompanionFeedTabContent(props: {
  onOpenTopic(nodeId: string): void;
  workspaceSync: CompanionFeedWorkspaceSync | null;
}) {
  const t = useTranslation();
  const { showFeedSearchBar } = useCompanionNavPreferences();
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<CompanionFeedListState>(INITIAL_FEED_LIST);
  const scope = useMemo<CompanionFeedScope>(() => ({ title: t('desktop.feed.allPosts') }), [t]);
  const changed = useCallback(() => setRevision((value) => value + 1), []);
  const exitArticle = useCallback(() => {
    setOpenItemId(null);
    setRevision((value) => value + 1);
  }, []);
  if (openItemId) {
    return <CompanionFeedArticleView
      fallbackFrame={(message) => <FeedPageFrame onBack={exitArticle} title={null}>
        <p role="status" className="py-6 text-companion-text-secondary">{message}</p>
      </FeedPageFrame>}
      itemId={openItemId} onChanged={changed} onExit={exitArticle}
      onOpenTopic={(nodeId) => { setOpenItemId(null); props.onOpenTopic(nodeId); }}
      revision={revision} workspaceSync={props.workspaceSync} />;
  }
  return <section className="companion-page-start pb-6" data-testid="companion-feed-tab">
    <CompanionFeedItemsView list={list} onChangeList={setList} onChanged={changed}
      onOpen={(itemId) => { setList((value) => ({ ...value, keepId: itemId })); setOpenItemId(itemId); }}
      revision={revision} scope={scope} showSearchBar={showFeedSearchBar} />
  </section>;
}

/** The Feed row at the top of the directory root; opens the Feed subscription tree over the directory. */
function CompanionFeedEntry(props: { onOpen(): void }) {
  const t = useTranslation();
  return <button type="button" className={`${companionFeedRowClassName} mb-4`} data-testid="companion-feed-entry" onClick={props.onOpen}>
    <span className="min-w-0 flex-1 truncate text-[15.5px] font-medium leading-5 text-foreground/90">{t('desktop.feed.title')}</span>
    <ChevronRight className="h-4 w-4 shrink-0 text-companion-text-tertiary" />
  </button>;
}

/**
 * Feed subscription tree opened from Directory: subscriptions, their posts and the reader.
 */
function CompanionFeedContent(props: { onClose(): void; onOpenTopic(nodeId: string): void; workspaceSync: CompanionFeedWorkspaceSync | null }) {
  const [page, setPage] = useState<FeedPage>({ kind: 'sources' });
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<CompanionFeedListState>(INITIAL_FEED_LIST);
  const back = () => {
    if (page.kind === 'article') setPage({ kind: 'items', scope: page.scope });
    else if (page.kind === 'items') setPage({ kind: 'sources' });
    else props.onClose();
    setRevision((value) => value + 1);
  };
  const changed = useCallback(() => setRevision((value) => value + 1), []);
  useFeedListAndroidBack(page.kind !== 'article', back);
  if (page.kind === 'article') {
    return <CompanionFeedArticleView
      fallbackFrame={(message) => <FeedPageFrame onBack={back} title={null}>
        <p role="status" className="py-6 text-companion-text-secondary">{message}</p>
      </FeedPageFrame>}
      itemId={page.itemId} onChanged={changed} onExit={back}
      onOpenTopic={props.onOpenTopic} revision={revision} workspaceSync={props.workspaceSync} />;
  }
  return <FeedPageFrame onBack={back} title={page.kind === 'items' ? page.scope.title : null}>
    {page.kind === 'sources'
      ? <FeedSources revision={revision} onOpen={(scope) => { setList(INITIAL_FEED_LIST); setPage({ kind: 'items', scope }); }} />
      : <CompanionFeedItemsView scope={page.scope} revision={revision} onChanged={changed} list={list} onChangeList={setList}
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

function FeedSources(props: { onOpen(scope: CompanionFeedScope): void; revision: number }) {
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
      <FeedSourceRow avatar={<FeedSourceAvatar feedUrl={source.id} iconData={source.iconData} size={22} title={source.title} />}
        count={source.unreadCount} subtitle={sourceSubtitle(source, t)} title={source.title}
        onOpen={() => props.onOpen({ sourceId: source.id, title: source.title })} />
    </li>)}
  </ul>;
}

function sourceSubtitle(source: FeedPhoneSource, t: ReturnType<typeof useTranslation>) {
  if (source.fetcherGone) return t('desktop.feed.fetcherGoneShort');
  return source.groupName;
}

function FeedSourceRow(props: { avatar?: ReactNode; count: number; onOpen(): void; subtitle: string | null; title: string }) {
  return <button type="button" className={companionFeedRowClassName} onClick={props.onOpen}>
    {props.avatar ? <span className="shrink-0">{props.avatar}</span> : null}
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15.5px] font-medium leading-5 text-foreground/90">{props.title}</span>
      {props.subtitle ? <span className="mt-1 block truncate text-[13px] leading-[18px] text-companion-text-tertiary">{props.subtitle}</span> : null}
    </span>
    {props.count > 0 ? <span className="shrink-0 text-[13px] font-medium text-companion-text-tertiary">{props.count}</span> : null}
    <ChevronRight className="h-4 w-4 shrink-0 text-companion-text-tertiary" />
  </button>;
}
