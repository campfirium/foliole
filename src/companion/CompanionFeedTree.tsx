import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Circle, CircleDot } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { groupFeedSubscriptions } from '../../lib/core/feed/feedSubscriptionGroups';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { FeedPhoneSource } from '../shared/platform/companion/runtime/companionFeed';
import { AppEmptyState } from '../shared/ui';
import { FeedSourceAvatar } from '../shared/ui/feed/FeedSourceAvatar';

import { companionFeedRowClassName, type CompanionFeedScope } from './CompanionFeedViews';
import { CompanionTopActionButton } from './CompanionTopActionButton';
import { useCompanionFeedSources } from './useCompanionFeed';

/** Like the desktop tree: folded groups and the unread filter outlive leaving Feed, not an app restart. */
const memory = { collapsed: new Set<string>() as ReadonlySet<string>, unreadOnly: true };

export function resetCompanionFeedTreeMemoryForTests() {
  memory.collapsed = new Set();
  memory.unreadOnly = true;
}

const sumUnread = (sources: FeedPhoneSource[]) => sources.reduce((sum, source) => sum + source.unreadCount, 0);

/** The subscription tree: all posts, collapsible groups, then subscriptions in no group. */
export function CompanionFeedTree(props: {
  frame(actions: ReactNode, children: ReactNode): ReactNode;
  onOpen(scope: CompanionFeedScope): void;
  onOpenAll(): void;
  revision: number;
}) {
  const t = useTranslation();
  const sources = useCompanionFeedSources(props.revision);
  const [collapsed, setCollapsed] = useState(memory.collapsed);
  const [unreadOnly, setUnreadOnly] = useState(memory.unreadOnly);
  const fold = (next: ReadonlySet<string>) => { memory.collapsed = next; setCollapsed(next); };
  const { groups, ungrouped } = groupFeedSubscriptions((sources ?? []).filter((source) => !unreadOnly || source.unreadCount > 0));
  const allCollapsed = groups.every((group) => collapsed.has(group.name));
  const actions = <div className="flex items-center">
    <CompanionTopActionButton icon={unreadOnly ? CircleDot : Circle} label={t('desktop.feed.showUnreadOnly')} pressed={unreadOnly}
      onClick={() => { memory.unreadOnly = !unreadOnly; setUnreadOnly(!unreadOnly); }} />
    <CompanionTopActionButton disabled={groups.length === 0} icon={allCollapsed ? ChevronsUpDown : ChevronsDownUp}
      label={t(allCollapsed ? 'desktop.nodeList.expandAll' : 'desktop.nodeList.collapseAll')}
      onClick={() => fold(allCollapsed ? new Set() : new Set(groups.map((group) => group.name)))} />
  </div>;
  if (!sources) return props.frame(null, null);
  if (sources.length === 0) {
    return props.frame(null, <AppEmptyState className="min-h-[50vh] px-4 text-companion-text-secondary" description=""
      surface="floating" title={t('desktop.feed.noSyncedSubscriptions')} />);
  }
  const sourceRow = (source: FeedPhoneSource, nested: boolean) => <li key={source.id}>
    <FeedTreeRow count={source.unreadCount} title={source.title}
      leading={<>{nested ? <span className="w-9 shrink-0" /> : null}<span className="flex w-9 shrink-0 justify-center">
        <FeedSourceAvatar feedUrl={source.id} iconData={source.iconData} size={22} title={source.title} />
      </span></>}
      onOpen={() => props.onOpen({ sourceId: source.id, title: source.title })} />
  </li>;
  return props.frame(actions, <ul>
    <li><FeedTreeRow count={sumUnread(sources)} leading={<span className="w-9 shrink-0" />}
      title={t('desktop.feed.allPosts')} onOpen={props.onOpenAll} /></li>
    {groups.map((group) => {
      const folded = collapsed.has(group.name);
      const toggle = () => {
        const next = new Set(collapsed);
        if (!next.delete(group.name)) next.add(group.name);
        fold(next);
      };
      return <li key={`group-${group.name}`}>
        <div className="flex items-stretch">
          <button type="button" aria-expanded={!folded} onClick={toggle}
            aria-label={t(folded ? 'desktop.feed.expandGroup' : 'desktop.feed.collapseGroup', { name: group.name })}
            className="flex w-9 shrink-0 items-center justify-center border-b border-companion-divider text-companion-text-tertiary">
            {folded ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          <FeedTreeRow count={sumUnread(group.subscriptions)} title={group.name}
            onOpen={() => props.onOpen({ groupName: group.name, title: group.name })} />
        </div>
        {folded ? null : <ul>{group.subscriptions.map((source) => sourceRow(source, true))}</ul>}
      </li>;
    })}
    {ungrouped.map((source) => sourceRow(source, false))}
  </ul>);
}

function FeedTreeRow(props: { count: number; leading?: ReactNode; onOpen(): void; title: string }) {
  return <button type="button" className={companionFeedRowClassName} onClick={props.onOpen}>
    {props.leading}
    <span className="min-w-0 flex-1 truncate text-[15.5px] font-medium leading-5 text-foreground/90">{props.title}</span>
    {props.count > 0 ? <span className="shrink-0 text-[13px] font-medium text-companion-text-tertiary">{props.count}</span> : null}
  </button>;
}
