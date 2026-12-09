import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { DEFAULT_FEED_FETCH_SETTINGS, normalizeFeedFetchSettings } from '../../../../lib/core/feed/feedSchedule';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => null }));

const { FeedFetchSettingsSection } = await import('./FeedSettingsSection');

it('keeps the local-network switch in Feed settings, off by default', () => {
  expect(DEFAULT_FEED_FETCH_SETTINGS.allowPrivateNetwork).toBe(false);
  expect(normalizeFeedFetchSettings({ intervalMinutes: 60 }).allowPrivateNetwork).toBe(false);
  const onChange = vi.fn();
  renderWithLocalization(<FeedFetchSettingsSection onChange={onChange} value={DEFAULT_FEED_FETCH_SETTINGS} />);
  const toggle = screen.getByRole('switch', { name: 'Allow local network addresses' });
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(toggle);
  expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_FEED_FETCH_SETTINGS, allowPrivateNetwork: true });
});
