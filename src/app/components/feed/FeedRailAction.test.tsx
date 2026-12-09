import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { FeedRailAction } from './FeedRailAction';
import { setFeedRailUnreadDot } from './feedRailUnreadDot';

vi.mock('./feedViewStore', () => ({
  sumFeedUnreadCounts: (counts: Record<string, number>) => Object.values(counts).reduce((total, count) => total + count, 0),
  useFeedUnreadCounts: () => ({ a: 150, b: 3 }),
  useFeedViewOpen: () => false
}));

afterEach(() => {
  act(() => setFeedRailUnreadDot(true));
});

function renderRail() {
  return render(<FeedRailAction className="" icon={<i />} label="Feed" onClick={() => undefined} />);
}

it('shows a plain dot, never a number, while posts are unread', () => {
  renderRail();
  expect(screen.getByTestId('feed-rail-unread-dot')).toBeInTheDocument();
  expect(screen.queryByText('99+')).toBeNull();
});

it('hides the dot once the setting is turned off', () => {
  renderRail();
  act(() => setFeedRailUnreadDot(false));
  expect(screen.queryByTestId('feed-rail-unread-dot')).toBeNull();
});
