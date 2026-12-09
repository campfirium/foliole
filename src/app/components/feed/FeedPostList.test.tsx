import { act, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';

import { setFeedListDensity } from './feedListDensity';
import { FeedItemList } from './FeedListParts';

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

afterEach(() => {
  act(() => setFeedListDensity('regular'));
});

function makeItem(overrides: Partial<FeedItemSummary> = {}): FeedItemSummary {
  return {
    author: null,
    contentKind: 'full',
    fetchedAt: new Date().toISOString(),
    id: 'item-1',
    imageUrl: null,
    isIgnored: false,
    isRead: false,
    libraryState: 'none',
    publishedAt: new Date().toISOString(),
    siteName: 'Site',
    sourceId: 's1',
    summary: 'Short summary.',
    title: 'Local-first storage',
    topicNodeId: 'node-feed-1',
    url: 'https://example.com/post-1',
    wordCount: 500,
    ...overrides
  };
}

it('keeps the unread dot out of the text flow and groups posts under one heading per day', () => {
  const today = new Date().toISOString();
  renderWithLocalization(
    <FeedItemList
      activeId={null}
      items={[
        makeItem({ id: 'a', isRead: false, publishedAt: today, siteName: 'Site' }),
        makeItem({ id: 'b', isRead: true, publishedAt: today, siteName: 'Site' })
      ]}
      onSelect={vi.fn()}
    />
  );
  expect(screen.getAllByTestId('feed-day-heading')).toHaveLength(1);
  expect(screen.getByTestId('feed-day-heading')).toHaveTextContent('Today');
  // The source name is the same text and in the same container whether the post is unread or read.
  const metaOf = (id: string) => screen.getByTestId(`feed-post-row-${id}`).querySelector('span.truncate')?.parentElement;
  expect(metaOf('a')?.textContent).toBe(metaOf('b')?.textContent);
  expect(metaOf('a')?.querySelector('[data-testid="feed-unread-dot"]')).toBeNull();
});

it('draws the compact post list with one-line rows and no thumbnail', () => {
  act(() => setFeedListDensity('compact'));
  {
    renderWithLocalization(
      <FeedItemList activeId={null} items={[makeItem({ id: 'a', imageUrl: 'https://example.com/a.png', summary: 'Opening text' })]} onSelect={vi.fn()} />
    );
    const row = screen.getByTestId('feed-post-row-a');
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('.line-clamp-2')).toBeNull();
    expect(row.querySelectorAll('.line-clamp-1')).toHaveLength(2);
  }
});

it('does not announce an empty list before the first read has settled', () => {
  const { rerender } = renderWithLocalization(<FeedItemList activeId={null} items={[]} loaded={false} onSelect={vi.fn()} />);
  expect(screen.queryByRole('status')).toBeNull();
  rerender(<FeedItemList activeId={null} items={[]} loaded onSelect={vi.fn()} />);
  expect(screen.getByRole('status')).toBeTruthy();
});
