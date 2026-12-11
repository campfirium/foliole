import { ChevronRight, TextAlignStart } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import { useCompanionNavPreferences } from '../shared/platform/companion/settings/companionNavPreferencesStore';

import { COMPANION_ANDROID_BACK_EVENT } from './companionAndroidBackEvent';
import { CompanionFeedArticleView } from './CompanionFeedArticle';
import { CompanionFeedItemsView } from './CompanionFeedItemsView';
import { CompanionFeedPageFrame } from './CompanionFeedPageFrame';
import type { CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';
import { CompanionFeedTree } from './CompanionFeedTree';
import {
  companionFeedRowClassName,
  INITIAL_FEED_LIST,
  type CompanionFeedListState,
  type CompanionFeedScope
} from './CompanionFeedViews';
import { CompanionPageTopBar } from './CompanionShellTopBar';

type FeedPage =
  | { kind: 'sources' }
  | { kind: 'items'; scope: CompanionFeedScope }
  | { itemId: string; kind: 'article'; order: string[]; scope: CompanionFeedScope };

/** The post after `itemId` in the order frozen when reading began. */
function adjacentFeedItemId(order: string[], itemId: string, step: 1 | -1) {
  const index = order.indexOf(itemId);
  return index < 0 ? null : order[index + step] ?? null;
}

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

/** The bottom Feed tab: flat stream of all posts, with the subscription tree one tap away. */
export function CompanionFeedTabContent(props: {
  onOpenTopic(nodeId: string): void;
  workspaceSync: CompanionFeedWorkspaceSync | null;
}) {
  const t = useTranslation();
  const [reading, setReading] = useState<{ itemId: string; order: string[] } | null>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<CompanionFeedListState>(INITIAL_FEED_LIST);
  const scope = useMemo<CompanionFeedScope>(() => ({ title: t('desktop.feed.allPosts') }), [t]);
  const changed = useCallback(() => setRevision((value) => value + 1), []);
  const exitArticle = useCallback(() => {
    setReading(null);
    setRevision((value) => value + 1);
  }, []);
  const closeTree = () => { setTreeOpen(false); changed(); };
  const topBar = <CompanionPageTopBar title={t('desktop.feed.title')} />;
  if (treeOpen) {
    return <CompanionFeedContent onClose={closeTree} onOpenAll={closeTree} onOpenTopic={props.onOpenTopic}
      workspaceSync={props.workspaceSync} />;
  }
  const read = (itemId: string, order: string[]) => {
    setList((value) => ({ ...value, keepId: itemId }));
    setReading({ itemId, order });
  };
  if (reading) {
    const nextId = adjacentFeedItemId(reading.order, reading.itemId, 1);
    const previousId = adjacentFeedItemId(reading.order, reading.itemId, -1);
    return <>{topBar}<CompanionFeedArticleView
      fallbackFrame={(message) => <CompanionFeedPageFrame onBack={exitArticle} title={null}>
        <p role="status" className="py-6 text-companion-text-secondary">{message}</p>
      </CompanionFeedPageFrame>}
      itemId={reading.itemId} onChanged={changed} onExit={exitArticle}
      onPrevious={previousId ? () => read(previousId, reading.order) : null}
      onNext={nextId ? () => read(nextId, reading.order) : null}
      onOpenTopic={(nodeId) => { setReading(null); props.onOpenTopic(nodeId); }}
      revision={revision} workspaceSync={props.workspaceSync} /></>;
  }
  const subscriptions = { icon: TextAlignStart, label: t('desktop.feed.subscriptions'), onClick: () => setTreeOpen(true) };
  return <CompanionFeedItemsView list={list} onChangeList={setList} onChanged={changed}
    onOpen={read}
    revision={revision} scope={scope}
    frame={(actions, children) => <>
      <CompanionPageTopBar title={t('desktop.feed.title')} leftAction={subscriptions} rightSlot={actions} />
      <section className="companion-page-start pb-6" data-testid="companion-feed-tab">{children}</section>
    </>} />;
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
 * The subscription tree with its post lists and reader, opened from Directory and from the Feed tab.
 * `onOpenAll` lets the tab answer "All posts" with the stream it already shows.
 */
function CompanionFeedContent(props: {
  onClose(): void;
  onOpenAll?(): void;
  onOpenTopic(nodeId: string): void;
  workspaceSync: CompanionFeedWorkspaceSync | null;
}) {
  const t = useTranslation();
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
  const read = (itemId: string, order: string[], scope: CompanionFeedScope) => {
    setList((value) => ({ ...value, keepId: itemId }));
    setPage({ itemId, kind: 'article', order, scope });
  };
  if (page.kind === 'article') {
    const nextId = adjacentFeedItemId(page.order, page.itemId, 1);
    const previousId = adjacentFeedItemId(page.order, page.itemId, -1);
    return <CompanionFeedArticleView
      fallbackFrame={(message) => <CompanionFeedPageFrame onBack={back} title={null}>
        <p role="status" className="py-6 text-companion-text-secondary">{message}</p>
      </CompanionFeedPageFrame>}
      itemId={page.itemId} onChanged={changed} onExit={back}
      onPrevious={previousId ? () => read(previousId, page.order, page.scope) : null}
      onNext={nextId ? () => read(nextId, page.order, page.scope) : null}
      onOpenTopic={props.onOpenTopic} revision={revision} workspaceSync={props.workspaceSync} />;
  }
  const frame = (title: string | null) => (actions: ReactNode, children: ReactNode) =>
    <CompanionFeedPageFrame actions={actions} onBack={back} title={title}>{children}</CompanionFeedPageFrame>;
  const openScope = (scope: CompanionFeedScope) => { setList(INITIAL_FEED_LIST); setPage({ kind: 'items', scope }); };
  if (page.kind === 'sources') {
    return <CompanionFeedTree frame={frame(null)} revision={revision} onOpen={openScope}
      onOpenAll={props.onOpenAll ?? (() => openScope({ title: t('desktop.feed.allPosts') }))} />;
  }
  return <CompanionFeedItemsView frame={frame(page.scope.title)} scope={page.scope} revision={revision} onChanged={changed}
    list={list} onChangeList={setList}
    onOpen={(itemId, order) => read(itemId, order, page.scope)} />;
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
