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

it('switches between Library and Feed surface targets with a 2-row Feed grid, follow switch, independent persistence, and live preview restore', async () => {
  renderWithMouseGestureProvider(
    <>
      <FeedOpenProbe />
      <SettingsPanel {...createProps()} desktopAdapters={settingsDesktopAdapters} />
    </>
  );

  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
  expect(screen.getByRole('radio', { name: 'Library' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('button', { name: 'Bottom document' })).toBeInTheDocument();

  // Switch to Feed target: shows 2-row Feed grid without footer row and defaults to following main.
  fireEvent.click(screen.getByRole('radio', { name: 'Feed' }));
  expect(screen.getByRole('radio', { name: 'Feed' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.queryByRole('button', { name: 'Bottom document' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Main subscriptions' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Main posts' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Main post' })).toBeInTheDocument();
  const followSwitch = screen.getByRole('switch', { name: 'Follow library workspace' });
  expect(followSwitch).toHaveAttribute('aria-checked', 'true');

  // Selecting a random palette under Feed enables independent Feed surface without mutating Library storage.
  fireEvent.click(screen.getByRole('button', { name: 'Random palette 1' }));
  await waitFor(() => {
    expect(followSwitch).toHaveAttribute('aria-checked', 'false');
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled)).toBe('true');
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfacePalette)).not.toBeNull();
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.workspaceSurfacePalette)).toBeNull();
  });

  // Previewing while editing Feed opens the underlying Feed view and restores Library on Escape.
  expect(screen.getByTestId('feed-open-probe')).toHaveTextContent('false');
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  await waitFor(() => {
    expect(screen.getByTestId('feed-open-probe')).toHaveTextContent('true');
  });
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => {
    expect(screen.getByTestId('feed-open-probe')).toHaveTextContent('false');
  });

  // Re-enabling Follow switches Feed back to inheriting the Library palette.
  fireEvent.click(followSwitch);
  await waitFor(() => {
    expect(followSwitch).toHaveAttribute('aria-checked', 'true');
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled)).toBe('false');
  });
  expect(screen.getByRole('button', { name: 'Left toolbar middle' })).toHaveStyle({
    backgroundColor: DEFAULT_WORKSPACE_SURFACE_PALETTE[0]
  });
});

it('jumps from Settings -> Feed quick entry straight into Appearance with the Feed target selected', async () => {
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
        renderFeedSettings(options) {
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

it('defaults the Appearance surface editor to Feed when settings open while Feed is active', async () => {
  openFeedView();
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} desktopAdapters={settingsDesktopAdapters} />);

  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
  await waitFor(() => {
    expect(screen.getByRole('radio', { name: 'Feed' })).toHaveAttribute('aria-checked', 'true');
  });
});
