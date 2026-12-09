import { Bookmark } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { type FeedListGroup, feedGroupHeading, groupFeedItemsByDay } from '../../../../lib/core/feed/feedListGroups';
import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { buildRemoteImageRenderUrl } from '../../../../lib/platform/remoteImageProtocolUrl';
import { projectMarkdownDisplayText } from '../../../features/nodes/model/nodeListLabelProjection';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';

import { type FeedListDensity, useFeedListDensity } from './feedListDensity';
import { useRevealActiveRowOnOpen } from './feedViewSession';

function feedGroupLabel(group: Pick<FeedListGroup<never>, 'date' | 'kind'>, locale: string, t: Translate) {
  return feedGroupHeading(group, locale, { today: t('desktop.feed.group.today'), yesterday: t('desktop.feed.group.yesterday') });
}

function FeedPostThumbnail({ imageUrl }: { imageUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!imageUrl || failed) return null;
  const src = buildRemoteImageRenderUrl({ nodeId: null, persist: false, sourceUrl: imageUrl });
  return (
    <img
      alt=""
      aria-hidden="true"
      className="mt-0.5 size-11 shrink-0 rounded-md border border-foreground/[0.06] object-cover"
      decoding="async"
      loading="lazy"
      onError={() => setFailed(true)}
      src={src}
    />
  );
}

// Title and summary share one line height so the body is always four equal lines: one title line + three summary lines, or two + two.
const POST_LINE_HEIGHT = 'calc((var(--navigation-title-font-size)+2px)*1.6)';
const POST_TITLE_CLASS_NAME = `[font-size:calc(var(--navigation-title-font-size)+2px)] [line-height:${POST_LINE_HEIGHT}]`;
const POST_SUMMARY_CLASS_NAME = `[font-size:var(--navigation-title-font-size)] [line-height:${POST_LINE_HEIGHT}]`;
const POST_BODY_MIN_HEIGHT_CLASS_NAME = `min-h-[calc(${POST_LINE_HEIGHT}*4)]`;
const POST_META_CLASS_NAME = '[font-size:var(--navigation-meta-font-size)] [line-height:var(--navigation-meta-line-height)]';

/** How many lines (1 or 2) the clamped title wraps to at the current width. */
function useTitleLineCount(enabled: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const [lines, setLines] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return undefined;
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
  }, [enabled]);
  return { lines, ref };
}

function FeedPostRow({ active, density, item, onSelect, showSource }: {
  active: boolean;
  density: FeedListDensity;
  item: FeedItemSummary;
  onSelect: (itemId: string) => void;
  showSource: boolean;
}) {
  const compact = density === 'compact';
  const summary = item.summary ? projectMarkdownDisplayText(item.summary).trim() : '';
  const unread = !item.isRead;
  const showSourceName = showSource && Boolean(item.siteName);
  const saved = item.libraryState === 'saved';
  const clamp = compact ? 'line-clamp-1' : 'line-clamp-2';
  const title = useTitleLineCount(!compact);
  const summaryLines = 4 - title.lines;
  // The unread dot sits in a gutter every row reserves, so a post turning read or unread moves nothing.
  const dotTop = compact ? 'top-[calc(0.5rem+(var(--navigation-title-font-size)+2px)*0.8-3px)]' : 'top-[calc(0.75rem+(var(--navigation-title-font-size)+2px)*0.8-3px)]';
  return (
    <li
      className="relative list-none"
      data-active={active ? 'true' : undefined}
      data-feed-read={item.isRead ? 'true' : 'false'}
    >
      <button
        aria-current={active ? 'true' : undefined}
        className={`relative flex w-full items-start gap-2.5 rounded-[7px] pl-[18px] pr-3 text-left transition-colors focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_1.5px_var(--role-accent)] ${compact ? 'py-2' : 'py-3'} ${
          active ? 'bg-[rgb(var(--role-ink-rgb)/0.08)]' : 'hover:bg-[var(--app-control-bg-hover-color)]'
        }`}
        data-testid={`feed-post-row-${item.id}`}
        onClick={() => onSelect(item.id)}
        type="button"
      >
        {unread ? (
          <span aria-hidden="true" className={`absolute left-[7px] size-1.5 rounded-full bg-[var(--role-accent)] ${dotTop}`} data-testid="feed-unread-dot" />
        ) : null}
        <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'gap-0.5' : 'gap-1.5'}`}>
          <div className={`flex min-w-0 flex-col ${compact ? '' : POST_BODY_MIN_HEIGHT_CLASS_NAME}`}>
            <span
              className={`${clamp} font-medium ${POST_TITLE_CLASS_NAME} ${unread || active ? 'text-foreground' : 'text-foreground/65'}`}
              ref={title.ref}
            >
              {saved ? (
                <Bookmark aria-hidden="true" className="mr-1 inline-block shrink-0 -translate-y-px fill-current align-middle text-[var(--role-accent)]" size={12} strokeWidth={1.8} />
              ) : null}
              {item.title}
            </span>
            {summary ? (
              <span
                className={`${clamp} ${POST_SUMMARY_CLASS_NAME} ${unread || active ? 'text-foreground/60' : 'text-foreground/45'}`}
                style={compact ? undefined : { WebkitLineClamp: summaryLines }}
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
        {compact ? null : <FeedPostThumbnail imageUrl={item.imageUrl} />}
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
  const density = useFeedListDensity();
  const scrollRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupFeedItemsByDay(items), [items]);
  useRevealActiveRowOnOpen(scrollRef, activeId, items.length);
  return (
    <div className="app-scrollbar workspace-region-main-topic flex min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1.5 pb-4 pt-0.5" data-testid="feed-item-list" ref={scrollRef}>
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
                  <FeedPostRow active={item.id === activeId} density={density} item={item} key={item.id} onSelect={onSelect} showSource={showSource} />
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

