import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { DEFAULT_FEED_FETCH_SETTINGS } from '../../../../lib/core/feed/feedSchedule';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { FeedRailAction } from './FeedRailAction';
import { FeedEnabledSwitch, FeedSettingsQuickLinks } from './FeedSettingsHeader';
import { FeedSettingsSection } from './FeedSettingsSection';
import { closeFeedView, notifyFeedDataChanged, openFeedView, setFeedEnabled } from './feedViewStore';

const { countUnread } = vi.hoisted(() => ({ countUnread: vi.fn() }));

vi.mock('../../../shared/platform/desktop/feedRepository', () => ({
  getFeedRepository: () => ({
    countUnread,
    loadFetchSettings: async () => DEFAULT_FEED_FETCH_SETTINGS,
    loadCloudFetchingSettings: async () => null,
    saveFetchSettings: async (next: unknown) => next
  })
}));

const preferenceKey = 'foliole-feed-rail-unread-dot';

afterEach(() => {
  localStorage.removeItem(preferenceKey);
  closeFeedView();
  countUnread.mockReset();
});

it('shows the unread dot for the saved non-dimming preference', async () => {
  localStorage.setItem(preferenceKey, 'false');
  countUnread.mockResolvedValue({ feed: 153 });
  renderWithLocalization(<FeedRailAction className="" icon={<svg />} label="Feed" onClick={() => undefined} />);

  const button = screen.getByRole('button', { name: 'Feed' });
  await waitFor(() => expect(button).toHaveAttribute('data-feed-unread', '153'));
  expect(screen.getByTestId('feed-rail-unread-dot')).toBeVisible();
  expect(button).not.toHaveAttribute('data-feed-dimmed');

  countUnread.mockResolvedValue({});
  act(() => notifyFeedDataChanged());
  await waitFor(() => expect(screen.queryByTestId('feed-rail-unread-dot')).not.toBeInTheDocument());
  expect(button).not.toHaveAttribute('data-feed-dimmed');
});

it('applies the selected unread style to the live rail and restores it on remount', async () => {
  countUnread.mockResolvedValue({});
  const content = (
    <>
      <FeedSettingsSection />
      <FeedRailAction className="" icon={<svg />} label="Feed" onClick={() => undefined} />
    </>
  );
  const view = renderWithLocalization(content);

  const button = screen.getByRole('button', { name: 'Feed' });
  expect(screen.queryByRole('switch', { name: 'Compact post list' })).not.toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Icon brightness' })).toBeChecked();
  expect(button).toHaveAttribute('data-feed-dimmed', 'true');
  act(() => openFeedView());
  expect(button).not.toHaveAttribute('data-feed-dimmed');
  act(() => closeFeedView());

  countUnread.mockResolvedValue({ feed: 5 });
  act(() => notifyFeedDataChanged());
  await waitFor(() => expect(button).not.toHaveAttribute('data-feed-dimmed'));
  expect(screen.queryByTestId('feed-rail-unread-dot')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'Unread dot' }));
  expect(screen.getByTestId('feed-rail-unread-dot')).toBeVisible();
  view.unmount();

  renderWithLocalization(content);
  expect(screen.getByRole('radio', { name: 'Unread dot' })).toBeChecked();
  expect(await screen.findByTestId('feed-rail-unread-dot')).toBeVisible();

  fireEvent.click(screen.getByRole('radio', { name: 'Icon brightness' }));
  expect(screen.queryByTestId('feed-rail-unread-dot')).not.toBeInTheDocument();
});

it('hides the shortcuts and every section once the header switch turns Feed off', async () => {
  countUnread.mockResolvedValue({});
  renderWithLocalization(<><FeedEnabledSwitch /><FeedSettingsQuickLinks /><FeedSettingsSection /></>);
  const master = await screen.findByRole('switch', { name: 'Enable Feed' });
  expect(screen.getByTestId('feed-settings-quick-links')).toBeInTheDocument();

  fireEvent.click(master);
  await waitFor(() => expect(screen.queryByTestId('feed-settings-quick-links')).not.toBeInTheDocument());
  expect(screen.getByTestId('feed-settings')).toBeEmptyDOMElement();
  act(() => setFeedEnabled(true));
});
