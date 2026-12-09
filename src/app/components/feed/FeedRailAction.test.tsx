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

it('tints the icon, never shows a number, while posts are unread', () => {
  renderRail();
  expect(screen.getByRole('button').dataset.feedUnreadTint).toBe('true');
  expect(screen.queryByText('99+')).toBeNull();
});

it('drops the tint once the setting is turned off', () => {
  renderRail();
  act(() => setFeedRailUnreadDot(false));
  expect(screen.getByRole('button').dataset.feedUnreadTint).toBeUndefined();
});
