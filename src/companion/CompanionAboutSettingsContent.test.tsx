import { screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../shared/platform/companion/runtime/installedAppVersion', () => ({
  loadInstalledCompanionVersion: vi.fn(async () => ({ build: '1', version: '0.8.7' }))
}));

import { APP_LANGUAGE_STORAGE_KEY } from '../shared/localization/appLanguage';
import { renderWithLocalization } from '../shared/localization/testLocalization';

import { CompanionAboutSettingsContent } from './CompanionAboutSettingsContent';

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
});

it('shows the License link alongside Changelog and Privacy policy in mobile About settings', async () => {
  renderWithLocalization(<CompanionAboutSettingsContent />);

  expect(await screen.findByRole('link', { name: 'Changelog' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Privacy policy' })).toBeInTheDocument();
  const link = screen.getByRole('link', { name: 'License' });
  expect(link).toHaveAttribute('href', 'https://github.com/campfirium/foliole#license');
});

it('localizes the mobile About License link in Simplified Chinese', async () => {
  window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'zh-Hans');
  renderWithLocalization(<CompanionAboutSettingsContent />);

  expect(await screen.findByRole('link', { name: '隐私政策' })).toBeInTheDocument();
  const link = screen.getByRole('link', { name: '许可证' });
  expect(link).toHaveAttribute('href', 'https://github.com/campfirium/foliole#license');
});
