import type { FeedItemSummary } from './feedStore.js';

export type FeedListGroupKind = 'today' | 'yesterday' | 'date';

export interface FeedListGroup<T extends Pick<FeedItemSummary, 'fetchedAt' | 'publishedAt'>> {
  /** The local calendar day the group stands for, as `YYYY-MM-DD`; also a stable React key. */
  dayKey: string;
  kind: FeedListGroupKind;
  /** The day itself, for `date` groups to format; `today` and `yesterday` are named by the caller. */
  date: Date;
  items: T[];
}

function localDayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Splits an already ordered post list into runs of the same local calendar day (published date, else fetched date),
 * so the list can show one day heading instead of repeating the date on every row. The order of the list is kept
 * as it is; a post whose date cannot be read joins the run before it.
 */
export function groupFeedItemsByDay<T extends Pick<FeedItemSummary, 'fetchedAt' | 'publishedAt'>>(
  items: readonly T[],
  now: Date = new Date()
): FeedListGroup<T>[] {
  const todayKey = localDayKey(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = localDayKey(yesterday);
  const groups: FeedListGroup<T>[] = [];
  for (const item of items) {
    const date = new Date(item.publishedAt ?? item.fetchedAt);
    const last = groups[groups.length - 1];
    if (Number.isNaN(date.getTime())) {
      if (last) last.items.push(item);
      else groups.push({ date: now, dayKey: 'unknown', items: [item], kind: 'date' });
      continue;
    }
    const dayKey = localDayKey(date);
    if (last && last.dayKey === dayKey) {
      last.items.push(item);
      continue;
    }
    groups.push({
      date,
      dayKey,
      items: [item],
      kind: dayKey === todayKey ? 'today' : dayKey === yesterdayKey ? 'yesterday' : 'date'
    });
  }
  return groups;
}

/** The heading of a day group: today and yesterday by the given names, other days as a date, with the year only outside this one. */
export function feedGroupHeading(
  group: Pick<FeedListGroup<never>, 'date' | 'kind'>,
  locale: string,
  names: { today: string; yesterday: string },
  now: Date = new Date()
) {
  if (group.kind === 'today') return names.today;
  if (group.kind === 'yesterday') return names.yesterday;
  const sameYear = group.date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) }).format(group.date);
}

/** One row of a post list drawn only where it is seen: a day heading, a post, or the end that loads the next page. */
export type FeedListRow<T> =
  | { first: boolean; group: FeedListGroup<T & Pick<FeedItemSummary, 'fetchedAt' | 'publishedAt'>>; key: string; kind: 'heading' }
  | { item: T; key: string; kind: 'post' }
  | { key: string; kind: 'more' };

/** The day groups laid out as one run of rows, the end row last while a further page may follow. */
export function feedListRows<T extends Pick<FeedItemSummary, 'fetchedAt' | 'id' | 'publishedAt'>>(
  items: readonly T[],
  hasMore: boolean,
  now: Date = new Date()
): FeedListRow<T>[] {
  const rows: FeedListRow<T>[] = [];
  groupFeedItemsByDay(items, now).forEach((group, index) => {
    rows.push({ first: index === 0, group, key: `day:${group.dayKey}:${index}`, kind: 'heading' });
    for (const item of group.items) rows.push({ item, key: item.id, kind: 'post' });
  });
  if (hasMore) rows.push({ key: `more:${items.length}`, kind: 'more' });
  return rows;
}
