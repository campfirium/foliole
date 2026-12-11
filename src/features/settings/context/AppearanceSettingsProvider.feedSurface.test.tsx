import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { closeFeedView, openFeedView } from '../../../app/components/feed/feedViewStore';
import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { DEFAULT_FEED_WORKSPACE_SURFACE_PALETTE } from '../model/feedWorkspaceSurfaceSettings';
import { DEFAULT_WORKSPACE_SURFACE_PALETTE } from '../model/workspaceSurfaceSettings';

import { AppearanceSettingsProvider, useAppearanceSettings } from './AppearanceSettingsProvider';

function FeedSurfaceHarness() {
  const appearance = useAppearanceSettings();
  return (
    <div>
      <span data-testid="active-target">{appearance.activeWorkspaceSurfaceTarget}</span>
      <span data-testid="active-rail">{appearance.activeWorkspaceSurfacePalette[0]}</span>
      <span data-testid="feed-enabled">{String(appearance.feedWorkspaceSurface.customEnabled)}</span>
      <span data-testid="feed-tone">{appearance.feedWorkspaceSurface.toneShift}</span>
      <button
        onClick={() => appearance.feedWorkspaceSurface.setPalette(['#58779a', '#bfd0df', '#dae5ed', '#ffffff', '#e5ebf0'])}
        type="button"
      >
        Set feed palette
      </button>
      <button onClick={() => appearance.feedWorkspaceSurface.setToneShift(50)} type="button">
        Soften feed
      </button>
      <button onClick={() => appearance.feedWorkspaceSurface.setCustomEnabled(false)} type="button">
        Follow main
      </button>
    </div>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  closeFeedView();
});

afterEach(() => {
  closeFeedView();
});

it('switches root workspace surface CSS variables when entering and leaving Feed with independent surface settings', async () => {
  const { unmount } = render(
    <AppearanceSettingsProvider>
      <FeedSurfaceHarness />
    </AppearanceSettingsProvider>
  );

  expect(document.documentElement.style.getPropertyValue('--workspace-region-main-rail-bg')).toBe(
    DEFAULT_WORKSPACE_SURFACE_PALETTE[0]
  );

  // Feed has its own mist-blue colors by default.
  act(() => openFeedView());
  await waitFor(() => {
    expect(screen.getByTestId('active-target')).toHaveTextContent('feed');
    expect(screen.getByTestId('feed-enabled')).toHaveTextContent('true');
    expect(document.documentElement.style.getPropertyValue('--workspace-region-main-rail-bg')).toBe(
      DEFAULT_FEED_WORKSPACE_SURFACE_PALETTE[0]
    );
  });

  // Setting a custom Feed palette enables independent mode and applies immediately in Feed.
  fireEvent.click(screen.getByRole('button', { name: 'Set feed palette' }));
  await waitFor(() => {
    expect(screen.getByTestId('feed-enabled')).toHaveTextContent('true');
    expect(document.documentElement.style.getPropertyValue('--workspace-region-main-rail-bg')).toBe('#58779a');
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled)).toBe('true');
  });

  // Tone shift adjusts Feed surface losslessly without affecting main.
  fireEvent.click(screen.getByRole('button', { name: 'Soften feed' }));
  await waitFor(() => {
    expect(screen.getByTestId('feed-tone')).toHaveTextContent('50');
    expect(document.documentElement.style.getPropertyValue('--workspace-region-main-rail-bg')).toBe('#acbbcd');
  });

  // Leaving Feed restores the main workspace surface immediately.
  act(() => closeFeedView());
  await waitFor(() => {
    expect(screen.getByTestId('active-target')).toHaveTextContent('main');
    expect(document.documentElement.style.getPropertyValue('--workspace-region-main-rail-bg')).toBe(
      DEFAULT_WORKSPACE_SURFACE_PALETTE[0]
    );
  });

  // Persists across remount and restores Feed colors when re-entering Feed.
  unmount();
  render(
    <AppearanceSettingsProvider>
      <FeedSurfaceHarness />
    </AppearanceSettingsProvider>
  );
  act(() => openFeedView());
  await waitFor(() => {
    expect(document.documentElement.style.getPropertyValue('--workspace-region-main-rail-bg')).toBe('#acbbcd');
  });

  // Switching back to follow main immediately inherits main workspace colors again.
  fireEvent.click(screen.getByRole('button', { name: 'Follow main' }));
  await waitFor(() => {
    expect(screen.getByTestId('feed-enabled')).toHaveTextContent('false');
    expect(document.documentElement.style.getPropertyValue('--workspace-region-main-rail-bg')).toBe(
      DEFAULT_WORKSPACE_SURFACE_PALETTE[0]
    );
  });
});
