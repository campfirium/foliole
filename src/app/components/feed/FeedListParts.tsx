import { Bookmark } from 'lucide-react';
import { type CSSProperties, useMemo, useRef } from 'react';

import { type FeedListGroup, feedGroupHeading, groupFeedItemsByDay } from '../../../../lib/core/feed/feedListGroups';
import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { projectMarkdownDisplayText } from '../../../features/nodes/model/nodeListLabelProjection';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';
import { LoadMoreSentinel, useKeepScrollAnchor } from '../../../shared/ui/LoadMoreSentinel';

import { FEED_ITEM_LIST_ID, focusFeedItemList } from './feedItemListFocus';
import { feedSummaryFontSize, feedSummaryLines, feedTitleFontSize, feedTitleLines } from './feedListLines';
import { useFollowActiveRow, useRevealActiveRowOnOpen } from './feedViewSession';

function feedGroupLabel(group: Pick<FeedListGroup<never>, 'date' | 'kind'>, locale: string, t: Translate) {
  return feedGroupHeading(group, locale, { today: t('desktop.feed.group.today'), yesterday: t('desktop.feed.group.yesterday') });
}

// The list has its own text sizes (set on its container); the source and date follow the summary.
const POST_TITLE_CLASS_NAME = '[font-size:var(--feed-title-font-size)] [line-height:calc(var(--feed-title-font-size)*1.6)]';
const POST_SUMMARY_CLASS_NAME = '[font-size:var(--feed-summary-font-size)] [line-height:calc((var(--feed-summary-font-size)+2px)*1.6)]';
const POST_META_CLASS_NAME = '[font-size:max(11px,calc(var(--feed-summary-font-size)-2px))] [line-height:max(17px,calc((var(--feed-summary-font-size)-2px)*1.5))]';

function FeedPostMarker({ saved, unread }: { saved: boolean; unread: boolean }) {
  if (!saved && !unread) return null;
  return (
    <span aria-hidden="true" className="absolute left-[5px] top-[calc(0.75rem+var(--feed-title-font-size)*0.8-5px)] grid size-2.5 place-items-center text-[var(--role-accent)]">
      {saved ? (
        <Bookmark className="fill-current" size={10} strokeWidth={1.8} />
      ) : (
        <span className="size-1.5 rounded-full bg-current" data-testid="feed-unread-dot" />
      )}
    </span>
  );
}

function FeedPostRow({ active, item, onSelect, showSource, summaryLines, titleLines }: {
  active: boolean;
  item: FeedItemSummary;
  onSelect: (itemId: string) => void;
  showSource: boolean;
  summaryLines: number;
  titleLines: number;
}) {
  const summary = item.summary ? projectMarkdownDisplayText(item.summary).trim() : '';
  const unread = !item.isRead;
  const showSourceName = showSource && Boolean(item.siteName);
  const saved = item.libraryState === 'saved';
  // The status marker uses the same gutter on every row, keeping titles aligned.
  return (
    <li
      className="relative scroll-mt-8 list-none"
      data-active={active ? 'true' : undefined}
      data-feed-read={item.isRead ? 'true' : 'false'}
      data-scroll-anchor={item.id}
    >
      <button
        aria-current={active ? 'true' : undefined}
        className={`relative flex w-full items-start gap-2.5 rounded-[7px] pl-[18px] pr-3 text-left transition-colors focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_1.5px_var(--role-accent)] py-3 ${
          active ? 'bg-[rgb(var(--role-ink-rgb)/0.08)]' : 'hover:bg-[var(--app-control-bg-hover-color)]'
        }`}
        data-testid={`feed-post-row-${item.id}`}
        onClick={() => {
          onSelect(item.id);
          // Shortcuts move the active post without moving focus, so a clicked row keeping focus would show a stale ring.
          focusFeedItemList();
        }}
        type="button"
      >
        <FeedPostMarker saved={saved} unread={unread} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex min-w-0 flex-col">
            <span
              className={`line-clamp-2 font-medium ${POST_TITLE_CLASS_NAME} ${unread || active ? 'text-foreground' : 'text-foreground/65'}`}
              style={{ WebkitLineClamp: titleLines }}
            >
              {item.title}
            </span>
            {summary && summaryLines > 0 ? (
              <span
                className={`line-clamp-2 ${POST_SUMMARY_CLASS_NAME} ${unread || active ? 'text-foreground/60' : 'text-foreground/45'}`}
                style={{ WebkitLineClamp: summaryLines }}
              >
                {summary}
              </span>
            ) : null}
          </div>
          {showSourceName ? (
            <div className={`flex items-center gap-1.5 text-foreground/48 ${POST_META_CLASS_NAME}`}>
              <span className="min-w-0 truncate">{item.siteName}</span>
            </div>
          ) : null}
        </div>
      </button>
    </li>
  );
}

/** Feed post list: title first, then the opening, then source and date; a single subscription leaves out its own name. */
export function FeedItemList({ activeId, hasBefore = false, hasMore = false, items, loaded = true, onLoadBefore, onLoadMore, onSelect, showSource = true }: {
  activeId: string | null;
  /** Whether pages above were let go; they are read back as the list nears its top. */
  hasBefore?: boolean;
  /** Whether a further page waits; its first rows load as the list nears its end. */
  hasMore?: boolean;
  items: FeedItemSummary[];
  /** False until the first read has settled; an empty list is not announced before then. */
  loaded?: boolean;
  onLoadBefore?: () => void;
  onLoadMore?: () => void;
  onSelect: (itemId: string) => void;
  showSource?: boolean;
}) {
  const { locale, t } = useLocalization();
  const scrollRef = useRef<HTMLDivElement>(null);
  const titleLines = feedTitleLines.useValue();
  const summaryLines = feedSummaryLines.useValue();
  const fontSizes = {
    '--feed-title-font-size': `${feedTitleFontSize.useValue()}px`,
    '--feed-summary-font-size': `${feedSummaryFontSize.useValue()}px`
  } as CSSProperties;
  const groups = useMemo(() => groupFeedItemsByDay(items), [items]);
  useRevealActiveRowOnOpen(scrollRef, activeId, items.length);
  useFollowActiveRow(scrollRef, activeId, items.length);
  useKeepScrollAnchor(scrollRef, items[0]?.id);
  return (
    <div className="app-scrollbar workspace-region-main-topic flex min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1.5 pb-4 pt-0.5 focus:outline-none" data-testid="feed-item-list" id={FEED_ITEM_LIST_ID} ref={scrollRef} style={fontSizes} tabIndex={-1}>
      <section aria-label={t('desktop.feed.title')} className="flex w-full flex-1 flex-col [overflow-anchor:none]">
        {hasBefore && onLoadBefore ? <LoadMoreSentinel edge="top" key={`top-${items[0]?.id}`} onVisible={onLoadBefore} rootRef={scrollRef} /> : null}
        <ul className="m-0 p-0">
          {groups.map((group, index) => (
            <li className="list-none" key={`${group.dayKey}-${index}`}>
              <div
                aria-level={3}
                className={`pl-[18px] pr-3 pb-1 font-medium tabular-nums text-foreground/48 ${POST_META_CLASS_NAME} ${index === 0 ? 'pt-1.5' : 'pt-3.5'}`}
                data-testid="feed-day-heading"
                role="heading"
              >
                {feedGroupLabel(group, locale, t)}
              </div>
              <ul className="m-0 p-0">
                {group.items.map((item) => (
                  <FeedPostRow active={item.id === activeId} item={item} key={item.id} onSelect={onSelect} showSource={showSource} summaryLines={summaryLines} titleLines={titleLines} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
        {hasMore && onLoadMore ? <LoadMoreSentinel key={`end-${items.length}-${items[0]?.id}`} onVisible={onLoadMore} rootRef={scrollRef} /> : null}
        {loaded && items.length === 0 ? <p className="px-3 pt-4 text-ui-md text-foreground/50" role="status">{t('desktop.feed.empty')}</p> : null}
      </section>
    </div>
  );
}

