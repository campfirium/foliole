import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { FeedRailAction } from './FeedRailAction';
import { closeFeedView, isFeedViewOpen, openFeedView, setFeedEnabled, toggleFeedView } from './feedViewStore';

afterEach(() => {
  act(() => {
    setFeedEnabled(true);
    closeFeedView();
  });
});

it('turning Feed off closes the Feed view and blocks every way back in', () => {
  act(() => openFeedView());
  expect(isFeedViewOpen()).toBe(true);
  act(() => setFeedEnabled(false));
  expect(isFeedViewOpen()).toBe(false);
  act(() => {
    openFeedView();
    toggleFeedView();
  });
  expect(isFeedViewOpen()).toBe(false);
  act(() => setFeedEnabled(true));
  act(() => openFeedView());
  expect(isFeedViewOpen()).toBe(true);
});

it('hides the rail button while Feed is off', () => {
  render(<FeedRailAction className="" icon={<span />} label="Feed" onClick={() => undefined} />);
  expect(screen.getByRole('button', { name: 'Feed' })).toBeTruthy();
  act(() => setFeedEnabled(false));
  expect(screen.queryByRole('button', { name: 'Feed' })).toBeNull();
});
