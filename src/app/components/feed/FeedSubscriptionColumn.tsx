import { ChevronDown, ChevronRight, Plus, RefreshCw, Rss, Settings2, X } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton } from '../../../shared/ui';

import { FeedAddSubscriptionForm, FeedSourceButton } from './FeedListParts';
import { feedGapShortText } from './feedManagementModel';
import { closeFeedView, sumFeedUnreadCounts, useFeedUnreadCounts } from './feedViewStore';
import type { useFeedViewModel } from './useFeedViewModel';

type FeedViewModel = ReturnType<typeof useFeedViewModel>;

export interface FeedSubscriptionGroup {
  name: string;
  subscriptions: FeedSubscription[];
}

/** Ungrouped subscriptions first, then each OPML folder in name order. */
export function groupFeedSubscriptions(subscriptions: FeedSubscription[]) {
  const ungrouped: FeedSubscription[] = [];
  const groups = new Map<string, FeedSubscription[]>();
  for (const subscription of subscriptions) {
    if (!subscription.groupName) {
      ungrouped.push(subscription);
      continue;
    }
    groups.set(subscription.groupName, [...(groups.get(subscription.groupName) ?? []), subscription]);
  }
  const named = [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, members]): FeedSubscriptionGroup => ({ name, subscriptions: members }));
  return { groups: named, ungrouped };
}

export function feedFetcherLabel(t: Translate, device: string | null) {
  return device ? t('desktop.feed.fetchedBy', { device }) : t('desktop.feed.fetchedByUnknown');
}

/** The Feed view's left column: all posts, groups and subscriptions with unread counts. */
export function FeedSubscriptionColumn({ managing, model, onManagingChange }: {
  managing: boolean;
  model: FeedViewModel;
  onManagingChange: (managing: boolean) => void;
}) {
  const { t } = useLocalization();
  const counts = useFeedUnreadCounts();
  const [adding, setAdding] = useState(false);
  const { groups, ungrouped } = useMemo(() => groupFeedSubscriptions(model.subscriptions), [model.subscriptions]);
  const selectSource = (id: string | null) => { model.setSourceId(id); onManagingChange(false); };
  const sourceButton = (source: FeedSubscription) => (
    <FeedSourceButton
      active={!managing && model.sourceId === source.id}
      count={counts[source.id] ?? 0}
      error={source.lastError}
      key={source.id}
      warning={source.autoFullTextPaused ? t('desktop.feed.fullText.pausedShort') : source.gap ? feedGapShortText(t, source.gap) : null}
      label={source.title}
      onClick={() => selectSource(source.id)}
    />
  );
  return (
    <nav aria-label={t('desktop.feed.subscriptions')} className="flex min-h-0 flex-col border-r border-foreground/[0.06]">
      <FeedColumnHeader busy={model.busy} managing={managing} onAdd={() => setAdding((value) => !value)} onManagingChange={onManagingChange} onRefresh={() => void model.refresh()} />
      {adding ? <FeedAddSubscriptionForm busy={model.busy} onSubmit={async (url, allow) => { if (await model.addSubscription(url, allow)) setAdding(false); }} /> : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" data-testid="feed-subscription-column">
        <FeedSourceButton
          active={!managing && model.sourceId === null && model.groupName === null}
          count={sumFeedUnreadCounts(counts)}
          label={t('desktop.feed.allPosts')}
          onClick={() => selectSource(null)}
        />
        {model.subscriptions.length === 0 && model.remoteSources.length === 0
          ? <p className="px-2 pt-3 text-ui-sm text-foreground/50">{t('desktop.feed.noSubscriptions')}</p> : null}
        {groups.map((group) => (
          <FeedGroupSection
            active={!managing && model.groupName === group.name}
            counts={counts}
            group={group}
            key={group.name}
            onSelect={() => { model.setGroupName(group.name); onManagingChange(false); }}
            renderSource={sourceButton}
          />
        ))}
        {ungrouped.length > 0 ? (
          <>
            <p className="px-2 pb-1 pt-3 text-ui-xs text-foreground/45">{t(groups.length > 0 ? 'desktop.feed.ungrouped' : 'desktop.feed.subscriptions')}</p>
            {ungrouped.map(sourceButton)}
          </>
        ) : null}
        <FeedRemoteSourceList
          activeId={managing ? null : model.sourceId}
          counts={counts}
          onSelect={selectSource}
          sources={model.remoteSources}
        />
      </div>
    </nav>
  );
}

/** Subscriptions another computer fetches: their posts arrive by sync. */
function FeedRemoteSourceList({ activeId, counts, onSelect, sources }: {
  activeId: string | null;
  counts: Record<string, number>;
  onSelect: (id: string) => void;
  sources: FeedRemoteSource[];
}) {
  const { t } = useLocalization();
  if (sources.length === 0) return null;
  return (
    <div data-testid="feed-remote-sources">
      <p className="px-2 pb-1 pt-3 text-ui-xs text-foreground/45">{t('desktop.feed.remoteSources')}</p>
      {sources.map((source) => (
        <FeedSourceButton
          active={activeId === source.id}
          count={counts[source.id] ?? 0}
          key={source.id}
          label={source.title}
          note={feedFetcherLabel(t, source.fetcherDeviceName)}
          onClick={() => onSelect(source.id)}
          warning={source.fetcherGone ? t('desktop.feed.fetcherGoneShort') : null}
        />
      ))}
    </div>
  );
}

function FeedColumnHeader({ busy, managing, onAdd, onManagingChange, onRefresh }: {
  busy: boolean;
  managing: boolean;
  onAdd: () => void;
  onManagingChange: (managing: boolean) => void;
  onRefresh: () => void;
}) {
  const { t } = useLocalization();
  return (
    <header className="flex min-h-[var(--workspace-top-toolbar-height)] items-center gap-1 px-3">
      <Rss aria-hidden="true" className="text-foreground/60" size={15} strokeWidth={1.8} />
      <h2 className="flex-1 text-ui-md font-medium">{t('desktop.feed.title')}</h2>
      <AppIconButton icon={<Plus aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.add')} onClick={onAdd} />
      <AppIconButton disabled={busy} icon={<RefreshCw aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.refresh')} onClick={onRefresh} />
      <AppIconButton aria-pressed={managing} icon={<Settings2 aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.manage')} onClick={() => onManagingChange(!managing)} />
      <AppIconButton icon={<X aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.close')} onClick={closeFeedView} />
    </header>
  );
}

function FeedGroupSection({ active, counts, group, onSelect, renderSource }: {
  active: boolean;
  counts: Record<string, number>;
  group: FeedSubscriptionGroup;
  onSelect: () => void;
  renderSource: (source: FeedSubscription) => ReactNode;
}) {
  const { t } = useLocalization();
  const [expanded, setExpanded] = useState(true);
  const unread = group.subscriptions.reduce((total, source) => total + (counts[source.id] ?? 0), 0);
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <div className="pt-2" data-feed-group={group.name}>
      <div className="flex items-center">
        <button
          aria-expanded={expanded}
          aria-label={t(expanded ? 'desktop.feed.collapseGroup' : 'desktop.feed.expandGroup', { name: group.name })}
          className="flex h-7 w-5 shrink-0 items-center justify-center text-foreground/45 hover:text-foreground/70"
          onClick={() => setExpanded((value) => !value)}
          type="button"
        >
          <Chevron aria-hidden="true" size={13} strokeWidth={1.8} />
        </button>
        <div className="min-w-0 flex-1">
          <FeedSourceButton active={active} count={unread} label={group.name} onClick={onSelect} />
        </div>
      </div>
      {expanded ? <div className="pl-4">{group.subscriptions.map(renderSource)}</div> : null}
    </div>
  );
}
