import { act, fireEvent, screen } from '@testing-library/react';
import { beforeAll, expect, it, vi } from 'vitest';

import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';

import { feedSummaryLines, feedTitleLines } from './feedListLines';
import { FeedItemList } from './FeedListParts';

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

function makeItem(overrides: Partial<FeedItemSummary> = {}): FeedItemSummary {
  return {
    author: null,
    contentKind: 'full',
    fetchedAt: new Date().toISOString(),
    id: 'item-1',
    imageUrl: null,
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

it('keeps the regular post layout when a previous version saved compact mode', () => {
  const retiredKey = 'foliole-feed-list-density';
  localStorage.setItem(retiredKey, 'compact');
  try {
    renderWithLocalization(
      <FeedItemList activeId={null} items={[makeItem({ id: 'a' })]} onSelect={vi.fn()} />
    );
    expect(screen.getByText('Local-first storage')).toHaveClass('line-clamp-2');
  } finally {
    localStorage.removeItem(retiredKey);
  }
});

it('does not announce an empty list before the first read has settled', () => {
  const { rerender } = renderWithLocalization(<FeedItemList activeId={null} items={[]} loaded={false} onSelect={vi.fn()} />);
  expect(screen.queryByRole('status')).toBeNull();
  rerender(<FeedItemList activeId={null} items={[]} loaded onSelect={vi.fn()} />);
  expect(screen.getByRole('status')).toBeTruthy();
});

it('hands focus back to the list after a row is clicked, so no stale focus ring stays on that row', () => {
  const onSelect = vi.fn();
  renderWithLocalization(
    <FeedItemList activeId={null} items={[makeItem({ id: 'a' }), makeItem({ id: 'b' })]} onSelect={onSelect} />
  );
  const row = screen.getByTestId('feed-post-row-a');
  row.focus();
  fireEvent.click(row);
  expect(onSelect).toHaveBeenCalledWith('a');
  expect(document.activeElement).toBe(screen.getByTestId('feed-item-list'));
});

it('scrolls the list after the selection moves, and leaves the scroll alone when the same list reloads', () => {
  const scrolled: (string | null)[] = [];
  const original = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = function scrollIntoView(this: HTMLElement) {
    scrolled.push(this.querySelector('button')?.dataset.testid ?? null);
  };
  try {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' })];
    const { rerender } = renderWithLocalization(<FeedItemList activeId="a" items={items} onSelect={vi.fn()} />);
    scrolled.length = 0;
    rerender(<FeedItemList activeId="b" items={items} onSelect={vi.fn()} />);
    expect(scrolled).toEqual(['feed-post-row-b']);
    rerender(<FeedItemList activeId="b" items={[...items, makeItem({ id: 'c' })]} onSelect={vi.fn()} />);
    expect(scrolled).toEqual(['feed-post-row-b']);
  } finally {
    HTMLElement.prototype.scrollIntoView = original;
  }
});

it('clamps titles and summaries to the saved line counts, leaving the summary out at zero', () => {
  renderWithLocalization(<FeedItemList activeId={null} items={[makeItem()]} onSelect={vi.fn()} />);
  expect(screen.getByText('Local-first storage').style.webkitLineClamp).toBe('2');
  expect(screen.getByText('Short summary.').style.webkitLineClamp).toBe('2');

  act(() => {
    feedTitleLines.set(3);
    feedSummaryLines.set(6);
  });
  expect(screen.getByText('Local-first storage').style.webkitLineClamp).toBe('3');
  expect(screen.getByText('Short summary.').style.webkitLineClamp).toBe('6');

  act(() => feedSummaryLines.set(0));
  expect(screen.queryByText('Short summary.')).toBeNull();
  localStorage.removeItem('foliole-feed-list-title-lines');
  localStorage.removeItem('foliole-feed-list-summary-lines');
});
