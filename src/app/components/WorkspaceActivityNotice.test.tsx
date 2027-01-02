import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { LocalizationProvider } from '../../shared/localization/LocalizationProvider';
import { translate } from '../../shared/localization/translations';
import { openExternalUrl } from '../../shared/platform/runtimeExternalNavigation';

import { WorkspaceActivityNotice } from './WorkspaceActivityNotice';

vi.mock('../../shared/platform/runtimeExternalNavigation', () => ({ openExternalUrl: vi.fn() }));

it('links the browser extension inside the message when a page needs a sign-in', () => {
  const message = translate('en', 'desktop.workspaceActivity.import.webLink.blocked');
  render(
    <LocalizationProvider>
      <WorkspaceActivityNotice message={message} offersClipper tone="error" />
    </LocalizationProvider>
  );

  expect(screen.getByRole('status')).toHaveTextContent(
    'This page needs a sign-in or verification, so only the link was saved. Try the Foliole Web Clipper extension.'
  );
  expect(screen.getByRole('status')).toHaveClass('pointer-events-auto');
  fireEvent.click(screen.getByRole('button', { name: 'Foliole Web Clipper extension' }));
  expect(openExternalUrl).toHaveBeenCalledWith('https://foliole.app/download/#web-clipper');
});
