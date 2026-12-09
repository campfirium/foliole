import { type ReactNode, useMemo } from 'react';

import { feedGroupHeading, groupFeedItemsByDay } from '../../lib/core/feed/feedListGroups';
import type { FeedItemSummary } from '../../lib/core/feed/feedStore';
import { useLocalization, useTranslation } from '../shared/localization/LocalizationProvider';

/** The phone post list under one heading per day, so a row does not repeat its date. */
export function FeedItemGroups(props: { items: FeedItemSummary[]; renderRow(item: FeedItemSummary): ReactNode }) {
  const t = useTranslation();
  const { locale } = useLocalization();
  const groups = useMemo(() => groupFeedItemsByDay(props.items), [props.items]);
  return <ul>{groups.map((group, index) => <li key={`${group.dayKey}-${index}`}>
    <div role="heading" aria-level={3} data-testid="companion-feed-day-heading"
      className={`pb-1 text-[13px] font-medium text-companion-text-tertiary ${index === 0 ? 'pt-1' : 'pt-4'}`}>
      {feedGroupHeading(group, locale, { today: t('desktop.feed.group.today'), yesterday: t('desktop.feed.group.yesterday') })}
    </div>
    <ul>{group.items.map((item) => <li key={item.id}>{props.renderRow(item)}</li>)}</ul>
  </li>)}</ul>;
}
