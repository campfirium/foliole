import { Bookmark } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { type FeedListGroup, feedGroupHeading, groupFeedItemsByDay } from '../../../../lib/core/feed/feedListGroups';
import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { projectMarkdownDisplayText } from '../../../features/nodes/model/nodeListLabelProjection';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';

import { FEED_ITEM_LIST_ID, focusFeedItemList } from './feedItemListFocus';
import { useFollowActiveRow, useRevealActiveRowOnOpen } from './feedViewSession';

function feedGroupLabel(group: Pick<FeedListGroup<never>, 'date' | 'kind'>, locale: string, t: Translate) {
  return feedGroupHeading(group, locale, { today: t('desktop.feed.group.today'), yesterday: t('desktop.feed.group.yesterday') });
}

// Title and summary share one line height so the body is always four equal lines: one title line + three summary lines, or two + two.
const POST_LINE_HEIGHT = 'calc((var(--navigation-title-font-size)+2px)*1.6)';
const POST_TITLE_CLASS_NAME = `[font-size:calc(var(--navigation-title-font-size)+2px)] [line-height:${POST_LINE_HEIGHT}]`;
const POST_SUMMARY_CLASS_NAME = `[font-size:var(--navigation-title-font-size)] [line-height:${POST_LINE_HEIGHT}]`;
const POST_BODY_MIN_HEIGHT_CLASS_NAME = `min-h-[calc(${POST_LINE_HEIGHT}*4)]`;
const POST_META_CLASS_NAME = '[font-size:var(--navigation-meta-font-size)] [line-height:var(--navigation-meta-line-height)]';

/** How many lines (1 or 2) the clamped title wraps to at the current width. */
function useTitleLineCount() {
  const ref = useRef<HTMLSpanElement>(null);
  const [lines, setLines] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      const height = el.getBoundingClientRect().height;
      setLines(lineHeight > 0 && height > lineHeight * 1.5 ? 2 : 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { lines, ref };
}

function FeedPostMarker({ saved, unread }: { saved: boolean; unread: boolean }) {
  if (!saved && !unread) return null;
  return (
    <span aria-hidden="true" className="absolute left-[5px] top-[calc(0.75rem+(var(--navigation-title-font-size)+2px)*0.8-5px)] grid size-2.5 place-items-center text-[var(--role-accent)]">
      {saved ? (
        <Bookmark className="fill-current" size={10} strokeWidth={1.8} />
      ) : (
        <span className="size-1.5 rounded-full bg-current" data-testid="feed-unread-dot" />
      )}
    </span>
  );
}

function FeedPostRow({ active, item, onSelect, showSource }: {
  active: boolean;
  item: FeedItemSummary;
  onSelect: (itemId: string) => void;
  showSource: boolean;
}) {
  const summary = item.summary ? projectMarkdownDisplayText(item.summary).trim() : '';
  const unread = !item.isRead;
  const showSourceName = showSource && Boolean(item.siteName);
  const saved = item.libraryState === 'saved';
  const title = useTitleLineCount();
  const summaryLines = 4 - title.lines;
  // The status marker uses the same gutter on every row, keeping titles aligned.
  return (
    <li
      className="relative scroll-mt-8 list-none"
      data-active={active ? 'true' : undefined}
      data-feed-read={item.isRead ? 'true' : 'false'}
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
          <div className={`flex min-w-0 flex-col ${POST_BODY_MIN_HEIGHT_CLASS_NAME}`}>
            <span
              className={`line-clamp-2 font-medium ${POST_TITLE_CLASS_NAME} ${unread || active ? 'text-foreground' : 'text-foreground/65'}`}
              ref={title.ref}
            >
              {item.title}
            </span>
            {summary ? (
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
export function FeedItemList({ activeId, items, loaded = true, onSelect, showSource = true }: {
  activeId: string | null;
  items: FeedItemSummary[];
  /** False until the first read has settled; an empty list is not announced before then. */
  loaded?: boolean;
  onSelect: (itemId: string) => void;
  showSource?: boolean;
}) {
  const { locale, t } = useLocalization();
  const scrollRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupFeedItemsByDay(items), [items]);
  useRevealActiveRowOnOpen(scrollRef, activeId, items.length);
  useFollowActiveRow(scrollRef, activeId, items.length);
  return (
    <div className="app-scrollbar workspace-region-main-topic flex min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1.5 pb-4 pt-0.5 focus:outline-none" data-testid="feed-item-list" id={FEED_ITEM_LIST_ID} ref={scrollRef} tabIndex={-1}>
      <section aria-label={t('desktop.feed.title')} className="flex w-full flex-1 flex-col">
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
                  <FeedPostRow active={item.id === activeId} item={item} key={item.id} onSelect={onSelect} showSource={showSource} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
        {loaded && items.length === 0 ? <p className="px-3 pt-4 text-ui-md text-foreground/50" role="status">{t('desktop.feed.empty')}</p> : null}
      </section>
    </div>
  );
}

