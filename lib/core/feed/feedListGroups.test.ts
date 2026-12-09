import { describe, expect, it } from 'vitest';

import { groupFeedItemsByDay } from './feedListGroups.js';

const now = new Date(2026, 11, 9, 15, 0);
const at = (month: number, day: number, hour = 9) => new Date(2026, month - 1, day, hour).toISOString();
const post = (id: string, publishedAt: string | null, fetchedAt = at(12, 9)) => ({ fetchedAt, id, publishedAt });

describe('groupFeedItemsByDay', () => {
  it('names today and yesterday and keeps older days as dates, in list order', () => {
    const groups = groupFeedItemsByDay([
      post('a', at(12, 9, 14)),
      post('b', at(12, 9, 8)),
      post('c', at(12, 8)),
      post('d', at(12, 1))
    ], now);
    expect(groups.map((group) => [group.kind, group.items.map((item) => item.id)])).toEqual([
      ['today', ['a', 'b']],
      ['yesterday', ['c']],
      ['date', ['d']]
    ]);
  });

  it('does not merge a day that comes back later in an ascending or mixed list', () => {
    const groups = groupFeedItemsByDay([post('a', at(12, 1)), post('b', at(12, 2)), post('c', at(12, 1))], now);
    expect(groups.map((group) => group.items.map((item) => item.id))).toEqual([['a'], ['b'], ['c']]);
  });

  it('falls back to the fetched date and keeps unreadable dates with the run before them', () => {
    const groups = groupFeedItemsByDay([post('a', null, at(12, 9)), post('b', 'not a date', 'also bad')], now);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('returns nothing for an empty list', () => {
    expect(groupFeedItemsByDay([], now)).toEqual([]);
  });
});
