import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { FeedRailAction } from './FeedRailAction';
import { setFeedRailUnreadDot } from './feedRailUnreadDot';

let unreadCounts: Record<string, number> = { a: 150, b: 3 };

vi.mock('./feedViewStore', () => ({
  sumFeedUnreadCounts: (counts: Record<string, number>) => Object.values(counts).reduce((total, count) => total + count, 0),
  useFeedEnabled: () => true,
  useFeedUnreadCounts: () => unreadCounts,
  useFeedViewOpen: () => false
}));

afterEach(() => {
  unreadCounts = { a: 150, b: 3 };
  act(() => setFeedRailUnreadDot(true));
});

function renderRail() {
  return render(<FeedRailAction className="" icon={<i />} label="Feed" onClick={() => undefined} />);
}

it('keeps the icon normal while posts are unread, and never shows a number', () => {
  renderRail();
  expect(screen.getByRole('button').dataset.feedDimmed).toBeUndefined();
  expect(screen.queryByText('99+')).toBeNull();
});

it('fades the icon when nothing is unread, unless the setting is off', () => {
  unreadCounts = {};
  const view = renderRail();
  expect(screen.getByRole('button').dataset.feedDimmed).toBe('true');
  act(() => setFeedRailUnreadDot(false));
  expect(screen.getByRole('button').dataset.feedDimmed).toBeUndefined();
  view.unmount();
});
