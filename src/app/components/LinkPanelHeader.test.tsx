import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createRef } from 'react';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import type { LinkPanelRecord } from './linkPanelState';
import { changeLinkPanelView } from './linkPanelView';

const mocks = vi.hoisted(() => ({ notice: vi.fn(), openExternal: vi.fn(), save: vi.fn() }));
vi.mock('../../shared/platform/runtimeExternalNavigation', async (original) => ({
  ...await original<typeof import('../../shared/platform/runtimeExternalNavigation')>(), openExternalUrl: mocks.openExternal
}));
vi.mock('../../shared/platform/external/linkPanelArticle', () => ({
  readLinkPanelArticle: vi.fn().mockResolvedValue({ inLibrary: false, kind: 'none' }), saveLinkPanelPage: mocks.save
}));
vi.mock('../../shared/ui/AppRuntimeNotice', async (original) => ({
  ...await original<typeof import('../../shared/ui/AppRuntimeNotice')>(), showAppRuntimeNotice: mocks.notice
}));

const { LinkPanelStack } = await import('./LinkPanelStack');

const panel: LinkPanelRecord = { canGoBack: true, canGoForward: false, currentUrl: 'https://www.example.com/post', id: 'one', title: 'A post' };
const onClose = vi.fn();

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} unobserve() {} });
});
beforeEach(() => {
  mocks.notice.mockReset();
  mocks.save.mockReset().mockResolvedValue('saved');
  onClose.mockReset();
  changeLinkPanelView({ compact: false, pageZoom: 100, textZoom: 100 });
  renderWithLocalization(<LinkPanelStack anchorRootRef={createRef()} onClose={onClose} onStateChange={vi.fn()} panels={[panel]} />);
  Object.assign(document.querySelector('webview')!, { getWebContentsId: () => 7 });
});

const dialog = () => screen.getByRole('dialog', { name: 'A post' });
const openTitleMenu = () => fireEvent.contextMenu(dialog().querySelector('header')!, { clientX: 40, clientY: 10 });

it('names the site beside the navigation and has no close button', () => {
  expect(within(dialog()).getByText('example.com')).toBeInTheDocument();
  expect(within(dialog()).getByRole('button', { name: 'Back' })).toBeEnabled();
  expect(within(dialog()).getByRole('button', { name: 'Forward' })).toBeDisabled();
  expect(within(dialog()).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
});

it('copies the address from the site name and opens the browser from its own button', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  fireEvent.click(within(dialog()).getByRole('button', { name: 'example.com' }));
  expect(writeText).toHaveBeenCalledWith(panel.currentUrl);
  await waitFor(() => expect(mocks.notice).toHaveBeenLastCalledWith('Address copied.', 'success'));
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Open in browser' }));
  expect(mocks.openExternal).toHaveBeenCalledWith(panel.currentUrl);
});

it('closes from the title bar menu', () => {
  openTitleMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: /Close/ }));
  expect(onClose).toHaveBeenCalledWith('one');
});

it('keeps every command in the menu once compact, and comes back from there', () => {
  openTitleMenu();
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Compact mode' }));
  expect(within(dialog()).queryByText('example.com')).not.toBeInTheDocument();
  expect(within(dialog()).getByRole('button', { name: 'More' })).toBeInTheDocument();
  openTitleMenu();
  for (const name of ['Back', 'Save to Inbox', 'Open in browser']) {
    expect(screen.getByRole('menuitem', { name })).toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Compact mode' }));
  expect(within(dialog()).getByText('example.com')).toBeInTheDocument();
});

it('zooms step by step with the menu open', () => {
  openTitleMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Zoom in' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Zoom in' }));
  expect(screen.getByText('120%')).toBeInTheDocument();
});

it('marks a page as saved only when it was', async () => {
  mocks.save.mockResolvedValueOnce('no_article');
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save to Inbox' }));
  await waitFor(() => expect(mocks.notice).toHaveBeenLastCalledWith(expect.stringContaining('not saved'), 'info'));
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Save to Inbox' }));
  expect(await within(dialog()).findByRole('button', { name: 'Saved' })).toBeInTheDocument();
  expect(mocks.save).toHaveBeenCalledWith(7);
  expect(onClose).not.toHaveBeenCalled();
});
