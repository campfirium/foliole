import { vi } from 'vitest';

import type { FeedItemSummary, FeedSubscription } from '../../../../lib/core/feed/feedStore';

import type { FeedModeValue } from './FeedModeContext';

function makeSubscription(id: string, title: string, groupName: string | null): FeedSubscription {
  return {
    allowPrivateNetwork: false,
    autoFullText: false,
    autoFullTextPaused: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    etag: null,
    failureCount: 0,
    feedUrl: `https://${id}.example/feed`,
    groupName,
    id,
    lastAttemptAt: null,
    lastError: null,
    lastModified: null,
    lastSuccessAt: null,
    localOnly: false,
    nextFetchAt: null,
    refreshIntervalMinutes: null,
    siteUrl: null,
    title
  };
}

export function makeItem(overrides: Partial<FeedItemSummary> = {}): FeedItemSummary {
  return {
    author: 'Simon Willison',
    contentKind: 'full',
    fetchedAt: '2026-12-08T10:00:00.000Z',
    id: 'item-1',
    imageUrl: null,
    isRead: false,
    libraryState: 'none',
    publishedAt: '2026-12-08T09:00:00.000Z',
    siteName: 'Simon Willison',
    sourceId: 's1',
    summary: 'Short summary.',
    title: 'Local-first storage',
    topicNodeId: 'node-feed-1',
    url: 'https://example.com/post-1',
    wordCount: 500,
    ...overrides
  };
}

export function makeFeedModeValue(overrides: Partial<FeedModeValue['model']> = {}): FeedModeValue {
  const model = {
    busy: false,
    currentId: null,
    filter: 'all' as const,
    groupName: null,
    items: [makeItem()],
    itemsLoaded: true,
    markAllRead: vi.fn(async () => undefined),
    markBelowRead: vi.fn(async () => undefined),
    hasBefore: false,
    hasMore: false,
    loadBefore: vi.fn(async () => undefined),
    loadMore: vi.fn(),
    openAllFeeds: vi.fn(),
    showScope: vi.fn(),
    query: '',
    refresh: vi.fn(async () => true),
    remoteSources: [],
    select: vi.fn(),
    setFilter: vi.fn(),
    setGroupName: vi.fn(),
    setQuery: vi.fn(),
    setSortDirection: vi.fn(),
    setSourceId: vi.fn(),
    sortDirection: 'desc' as const,
    sourceId: null,
    step: vi.fn(),
    subscriptionsLoaded: true,
    subscriptions: [
      makeSubscription('s1', 'Simon Willison', 'Tech'),
      makeSubscription('s2', 'Probe Feed', null)
    ],
    ...overrides
  };
  return {
    commands: {
      openNode: vi.fn(),
      openOriginal: vi.fn(),
      save: vi.fn(async () => undefined),
      setRead: vi.fn(async () => undefined)
    },
    current: null,
    model,
    openSettings: vi.fn(),
    openWebPageRules: vi.fn(),
    readerRef: { current: null },
    searchOpen: false,
    setSearchOpen: vi.fn(),
    shortcutsOpen: false
  };
}
