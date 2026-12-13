import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { closeFeedView, openFeedView, useFeedViewOpen } from '../../../app/components/feed/feedViewStore';
import { settingsDesktopAdapters } from '../../../app/components/settingsDesktopAdapters';
import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { DEFAULT_WORKSPACE_SURFACE_PALETTE } from '../model/workspaceSurfaceSettings';

import { SettingsPanel } from './SettingsPanel';
import { createProps, renderWithMouseGestureProvider } from './SettingsPanel.testUtils';

function FeedOpenProbe() {
  return <span data-testid="feed-open-probe">{String(useFeedViewOpen())}</span>;
}

beforeEach(() => {
  window.localStorage.clear();
  delete window.electronAPI;
  closeFeedView();
});

afterEach(() => {
  closeFeedView();
});

it('starts unlinked in light mode, disables Feed while linked, switches to Feed 2-row grid on unlink, previews Feed, and returns to Main on relink', async () => {
  renderWithMouseGestureProvider(
    <>
      <FeedOpenProbe />
      <SettingsPanel {...createProps()} desktopAdapters={settingsDesktopAdapters} />
    </>
  );

  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
  const mainTab = screen.getByRole('radio', { name: 'Main' });
  const feedTab = screen.getByRole('radio', { name: 'Feed' });
  expect(mainTab).toHaveAttribute('aria-checked', 'true');
  expect(feedTab).not.toBeDisabled();
  expect(screen.getByRole('button', { name: 'Bottom document' })).toBeInTheDocument();

  // Linking Feed to Main disables the Feed tab until unlinked again.
  fireEvent.click(screen.getByRole('button', { name: 'Link Feed to Main' }));
  await waitFor(() => {
    expect(feedTab).toBeDisabled();
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled)).toBe('false');
  });

  // Clicking the middle link icon unlinks Feed and activates the 2-row Feed preview grid.
  fireEvent.click(screen.getByRole('button', { name: 'Unlink Feed to customize separately' }));
  await waitFor(() => {
    expect(feedTab).not.toBeDisabled();
    expect(feedTab).toHaveAttribute('aria-checked', 'true');
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled)).toBe('true');
  });
  expect(screen.queryByRole('button', { name: 'Bottom document' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Main subscriptions' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Main posts' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Main post' })).toBeInTheDocument();

  // Selecting a random palette under Feed persists only to Feed storage.
  fireEvent.click(screen.getByRole('button', { name: 'Random palette 1' }));
  await waitFor(() => {
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfacePalette)).not.toBeNull();
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.workspaceSurfacePalette)).toBeNull();
  });

  // Previewing while editing Feed opens the underlying Feed view and restores Main on Escape.
  expect(screen.getByTestId('feed-open-probe')).toHaveTextContent('false');
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  await waitFor(() => {
    expect(screen.getByTestId('feed-open-probe')).toHaveTextContent('true');
  });
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => {
    expect(screen.getByTestId('feed-open-probe')).toHaveTextContent('false');
  });

  // Clicking the link icon again relinks Feed to Main, switches back to Main, and disables Feed tab.
  fireEvent.click(screen.getByRole('button', { name: 'Link Feed to Main' }));
  await waitFor(() => {
    expect(mainTab).toHaveAttribute('aria-checked', 'true');
    expect(feedTab).toBeDisabled();
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled)).toBe('false');
  });
  expect(screen.getByRole('button', { name: 'Left toolbar middle' })).toHaveStyle({
    backgroundColor: DEFAULT_WORKSPACE_SURFACE_PALETTE[0]
  });
});

it('jumps from Settings -> Feed quick entry into Appearance and selects Feed when already unlinked', async () => {
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled, 'true');
  window.electronAPI = {
    getWindowWidthRatio: async () => 1,
    onWindowResized: () => () => undefined
  } as unknown as NonNullable<typeof window.electronAPI>;
  const onOpenFeedAppearanceSpy = vi.fn();
  renderWithMouseGestureProvider(
    <SettingsPanel
      {...createProps()}
      desktopAdapters={{
        ...settingsDesktopAdapters,
        renderFeedQuickLinks(options) {
          return (
            <button
              onClick={() => {
                onOpenFeedAppearanceSpy();
                options?.onOpenAppearance?.();
              }}
              type="button"
            >
              Open appearance settings
            </button>
          );
        }
      }}
      requestedCategory="feed"
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Open appearance settings' }));
  expect(onOpenFeedAppearanceSpy).toHaveBeenCalledTimes(1);

  await waitFor(() => {
    expect(screen.getByRole('radio', { name: 'Feed' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Main post' })).toBeInTheDocument();
  });
});

it('defaults the Appearance surface editor to Feed when Feed is open and already unlinked', async () => {
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled, 'true');
  openFeedView();
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} desktopAdapters={settingsDesktopAdapters} />);

  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
  await waitFor(() => {
    expect(screen.getByRole('radio', { name: 'Feed' })).toHaveAttribute('aria-checked', 'true');
  });
});
