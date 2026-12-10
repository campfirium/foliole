import { ChevronDown, ChevronRight } from 'lucide-react';
import { type ComponentProps, useState } from 'react';

import { classifyFeedFailure } from '../../../../lib/core/feed/feedFailure';
import type { FeedSourceItemStats, FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';

import { FEED_UNGROUPED_COLLAPSE_KEY, groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { FeedSubscriptionDetails } from './FeedSubscriptionDetails';
import { FEED_TABLE_COLUMNS, FeedSubscriptionRow } from './FeedSubscriptionRow';

function TriCheckbox({ ariaLabel, checked, className, dataTestId, disabled, indeterminate, onChange }: {
  ariaLabel: string;
  checked: boolean;
  className: string;
  dataTestId?: string;
  disabled?: boolean;
  indeterminate: boolean;
  onChange: () => void;
}) {
  return (
    <input
      aria-label={ariaLabel}
      checked={checked}
      className={`size-3.5 cursor-pointer rounded accent-foreground ${className}`}
      data-testid={dataTestId}
      disabled={disabled}
      onChange={onChange}
      ref={(element) => { if (element) element.indeterminate = indeterminate; }}
      type="checkbox"
    />
  );
}

function FeedGroupHeader({ allSelected, count, name, onToggle, onToggleSelect, open, selectionActive, someSelected }: {
  allSelected: boolean;
  count: number;
  name: string;
  onToggle: () => void;
  onToggleSelect: () => void;
  open: boolean;
  selectionActive: boolean;
  someSelected: boolean;
}) {
  const { t } = useLocalization();
  return (
    <div className="group flex items-center gap-3 px-2 pb-1.5 pt-4 text-ui-sm text-foreground/60">
      <label className="flex size-6 cursor-pointer items-center justify-center">
        <TriCheckbox
          ariaLabel={t('desktop.feed.manage.selectGroup', { name })}
          checked={allSelected}
          className={someSelected || selectionActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-70 focus-visible:opacity-100'}
          dataTestId={`feed-select-group-${name}`}
          indeterminate={someSelected && !allSelected}
          onChange={onToggleSelect}
        />
      </label>
      <button aria-expanded={open} className="inline-flex items-center gap-1.5 text-left hover:text-foreground" data-feed-group={name} onClick={onToggle} type="button">
        {open ? <ChevronDown aria-hidden="true" className="text-foreground/50" size={14} /> : <ChevronRight aria-hidden="true" className="text-foreground/50" size={14} />}
        <span className="font-medium">{name}</span>
        <span className="text-foreground/40">{count}</span>
      </button>
    </div>
  );
}

function FeedTableSection({ bufferView, everyFeedFailing, expandedId, groupNames, members, name, now, onOpenMenu, onToggle, onToggleGroup, onToggleSelectIds, open, selectedIds, stats }: {
  bufferView: FeedBufferSettingsView | null;
  everyFeedFailing: boolean;
  expandedId: string | null;
  groupNames: readonly string[];
  members: FeedSubscription[];
  name: string | null;
  now: number;
  onOpenMenu: ComponentProps<typeof FeedSubscriptionRow>['onOpenMenu'];
  onToggle: (id: string) => void;
  onToggleGroup: () => void;
  onToggleSelectIds: (ids: readonly string[]) => void;
  open: boolean;
  selectedIds: ReadonlySet<string>;
  stats: Record<string, FeedSourceItemStats>;
}) {
  const memberIds = members.map((member) => member.id);
  const selectedInGroup = memberIds.filter((id) => selectedIds.has(id)).length;
  const selectionActive = selectedIds.size > 0;
  return (
    <div>
      {name === null ? null : (
        <FeedGroupHeader
          allSelected={memberIds.length > 0 && selectedInGroup === memberIds.length}
          count={members.length}
          name={name}
          onToggle={onToggleGroup}
          onToggleSelect={() => onToggleSelectIds(memberIds)}
          open={open}
          selectionActive={selectionActive}
          someSelected={selectedInGroup > 0}
        />
      )}
      {open ? members.map((subscription) => {
        const failure = classifyFeedFailure(subscription, { everyFeedFailing, now });
        return (
          <FeedSubscriptionRow
            count={stats[subscription.id]?.count ?? 0}
            expanded={expandedId === subscription.id}
            failure={failure}
            key={subscription.id}
            latestAt={stats[subscription.id]?.latestAt ?? null}
            onOpenMenu={onOpenMenu}
            onToggle={() => onToggle(subscription.id)}
            onToggleSelect={() => onToggleSelectIds([subscription.id])}
            selected={selectedIds.has(subscription.id)}
            selectionActive={selectionActive}
            subscription={subscription}
          >
            {expandedId === subscription.id ? (
              <FeedSubscriptionDetails bufferView={bufferView} failure={failure} groupNames={groupNames} onCollapse={() => onToggle(subscription.id)} subscription={subscription} />
            ) : null}
          </FeedSubscriptionRow>
        );
      }) : null}
    </div>
  );
}

function FeedTableHeaderRow({ onToggleAll, selectedVisible, visibleCount }: {
  onToggleAll: () => void;
  selectedVisible: number;
  visibleCount: number;
}) {
  const { t } = useLocalization();
  return (
    <div className={`grid items-center gap-3 border-b border-foreground/[0.08] px-2 py-2 text-ui-xs text-foreground/45 ${FEED_TABLE_COLUMNS}`}>
      <label className="flex size-6 cursor-pointer items-center justify-center">
        <TriCheckbox
          ariaLabel={t('desktop.feed.manage.selectAll')}
          checked={visibleCount > 0 && selectedVisible === visibleCount}
          className={selectedVisible > 0 ? 'opacity-100' : 'opacity-50 hover:opacity-100'}
          dataTestId="feed-select-all"
          disabled={visibleCount === 0}
          indeterminate={selectedVisible > 0 && selectedVisible < visibleCount}
          onChange={onToggleAll}
        />
      </label>
      <span>{t('desktop.feed.manage.column.name')}</span>
      <span className="text-right">{t('desktop.feed.manage.column.posts')}</span>
      <span className="text-right">{t('desktop.feed.manage.column.lastPost')}</span>
      <span />
    </div>
  );
}

/** The management table: the column titles with select-all, then the subscriptions under collapsible groups, ungrouped last. */
export function FeedSubscriptionTable({ bufferView, everyFeedFailing, expandedId, groupNames, now, onOpenMenu, onToggle, onToggleSelectIds, selectedIds, stats, subscriptions, total }: {
  bufferView: FeedBufferSettingsView | null;
  everyFeedFailing: boolean;
  expandedId: string | null;
  groupNames: readonly string[];
  now: number;
  onOpenMenu: ComponentProps<typeof FeedSubscriptionRow>['onOpenMenu'];
  onToggle: (id: string) => void;
  onToggleSelectIds: (ids: readonly string[]) => void;
  selectedIds: ReadonlySet<string>;
  stats: Record<string, FeedSourceItemStats>;
  subscriptions: FeedSubscription[];
  total: number;
}) {
  const { t } = useLocalization();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  if (total === 0) return <p className="px-2 py-3 text-ui-md text-foreground/64">{t('desktop.feed.noSubscriptions')}</p>;
  const { groups, ungrouped } = groupFeedSubscriptions(subscriptions);
  const sections = [
    ...groups.map((group) => ({ key: group.name, members: group.subscriptions, name: group.name })),
    ...(ungrouped.length > 0 ? [{ key: FEED_UNGROUPED_COLLAPSE_KEY, members: ungrouped, name: groups.length > 0 ? t('desktop.feed.ungrouped') : null }] : [])
  ];
  const visibleIds = subscriptions.map((subscription) => subscription.id);
  const selectedVisible = visibleIds.filter((id) => selectedIds.has(id)).length;
  const toggleGroup = (key: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  return (
    <div>
      <FeedTableHeaderRow onToggleAll={() => onToggleSelectIds(visibleIds)} selectedVisible={selectedVisible} visibleCount={visibleIds.length} />
      {sections.map((section) => (
        <FeedTableSection
          bufferView={bufferView}
          everyFeedFailing={everyFeedFailing}
          expandedId={expandedId}
          groupNames={groupNames}
          key={section.key}
          members={section.members}
          name={section.name}
          now={now}
          onOpenMenu={onOpenMenu}
          onToggle={onToggle}
          onToggleGroup={() => toggleGroup(section.key)}
          onToggleSelectIds={onToggleSelectIds}
          open={section.name === null || !collapsed.has(section.key)}
          selectedIds={selectedIds}
          stats={stats}
        />
      ))}
    </div>
  );
}
