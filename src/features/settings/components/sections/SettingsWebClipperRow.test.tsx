import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { LocalizationProvider } from '../../../../shared/localization/LocalizationProvider';
import { openExternalUrl } from '../../../../shared/platform/runtimeExternalNavigation';
import { WEB_CLIPPER_STORE_LINKS } from '../../../../shared/platform/webClipperLinks';

import { SettingsWebClipperRow } from './SettingsWebClipperRow';

vi.mock('../../../../shared/platform/runtimeExternalNavigation', () => ({ openExternalUrl: vi.fn() }));

it('offers both official stores', () => {
  render(<LocalizationProvider><SettingsWebClipperRow /></LocalizationProvider>);

  expect(screen.getByText('Foliole Web Clipper')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Chrome Web Store' }));
  fireEvent.click(screen.getByRole('button', { name: 'Firefox Add-ons' }));
  expect(vi.mocked(openExternalUrl).mock.calls.flat()).toEqual([WEB_CLIPPER_STORE_LINKS.chrome, WEB_CLIPPER_STORE_LINKS.firefox]);
});
