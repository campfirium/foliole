import { describe, expect, it } from 'vitest';

import { findAdjacentFeedScope, type FeedScope } from './feedScopeStep';

const BASE = {
  collapsedGroups: new Set<string>(),
  remoteSources: [{ id: 'remote' }],
  subscriptions: [
    { groupName: null, id: 'loose' }, { groupName: 'News', id: 'n1' }, { groupName: 'News', id: 'n2' }, { groupName: 'Art', id: 'a1' }
  ],
  unreadCounts: null
};

function walk(delta: 1 | -1, options: Partial<Parameters<typeof findAdjacentFeedScope>[0]> = {}, from: FeedScope = { groupName: null, sourceId: null }) {
  const seen: string[] = [];
  let scope: FeedScope | null = from;
  while ((scope = findAdjacentFeedScope({ ...BASE, ...options, ...scope, delta }))) seen.push(scope.groupName ?? scope.sourceId ?? 'all');
  return seen;
}

describe('findAdjacentFeedScope', () => {
  it('walks the tree as drawn and stops at both ends', () => {
    expect(walk(1)).toEqual(['Art', 'a1', 'News', 'n1', 'n2', 'loose', 'remote']);
    expect(walk(-1, {}, { groupName: null, sourceId: 'remote' })).toEqual(['loose', 'n2', 'n1', 'News', 'a1', 'Art', 'all']);
  });

  it('passes over feeds in a collapsed folder', () => {
    expect(walk(1, { collapsedGroups: new Set(['News']) })).toEqual(['Art', 'a1', 'News', 'loose', 'remote']);
  });

  it('passes over rows without unread posts, going on from the place of a finished one', () => {
    const unreadCounts = { n2: 3, remote: 1 };
    expect(walk(1, { unreadCounts })).toEqual(['News', 'n2', 'remote']);
    expect(walk(1, { unreadCounts }, { groupName: null, sourceId: 'n1' })).toEqual(['n2', 'remote']);
    expect(walk(-1, { unreadCounts }, { groupName: 'Art', sourceId: null })).toEqual(['all']);
  });
});
