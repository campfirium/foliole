import { Bookmark } from 'lucide-react';

import type { FeedItemSummary } from '../../lib/core/feed/feedStore';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { FeedPhoneSource } from '../shared/platform/companion/runtime/companionFeed';
import { FeedSourceAvatar } from '../shared/ui/feed/FeedSourceAvatar';

import { companionFeedRowClassName } from './CompanionFeedViews';

export function CompanionFeedItemRow(props: {
  item: FeedItemSummary;
  onOpen(): void;
  /** False in one subscription's own list, where every row would repeat the title above. */
  showSource: boolean;
  source: FeedPhoneSource | undefined;
}) {
  const { item, source } = props;
  const meta = item.siteName ?? source?.title;
  return <button type="button" className={`${companionFeedRowClassName} items-start`} data-testid={`companion-feed-item-${item.id}`} data-scroll-anchor={item.id}
    onClick={props.onOpen}>
    <FeedItemMark item={item} />
    <span className="min-w-0 flex-1">
      <span className={`line-clamp-2 text-[15.5px] leading-5 ${item.isRead ? 'font-normal text-companion-text-secondary' : 'font-medium text-foreground/90'}`}>
        {item.title}
      </span>
      {item.summary ? <span className="mt-1 line-clamp-3 text-[13px] leading-[18px] text-companion-text-secondary">{item.summary}</span> : null}
      {props.showSource && meta ? <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[12.5px] leading-[18px] text-companion-text-tertiary">
        <FeedSourceAvatar feedUrl={item.sourceId} iconData={source?.iconData ?? null} size={14} title={source?.title ?? meta} />
        <span className="truncate">{meta}</span>
      </span> : null}
    </span>
  </button>;
}

/** The slot is always reserved, so a post turning read, unread or saved moves nothing. */
function FeedItemMark({ item }: { item: FeedItemSummary }) {
  const t = useTranslation();
  return <span className="mt-1 flex h-3 w-3 shrink-0 items-center justify-center">
    {item.libraryState === 'saved'
      ? <Bookmark role="img" aria-label={t('desktop.feed.filter.saved')} data-testid="companion-feed-saved-mark"
        className={`size-3 fill-current ${item.isRead ? 'text-companion-text-tertiary' : 'text-companion-accent'}`} />
      : item.isRead ? null
        : <span aria-hidden="true" data-testid="companion-feed-unread-dot" className="size-1.5 rounded-full bg-companion-accent" />}
  </span>;
}
