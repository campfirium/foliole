import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return {
    Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false },
    registerPlugin: () => ({ ...createCompanionNativeSyncStub(), stopSyncGroupProvider: async () => {}, addListener: async () => ({ remove: async () => {} }) })
  };
});

import { saveCompanionNavigationResume } from '../shared/platform/companion/runtime/companionNavigationResume';
import {
  resetCompanionNavPreferencesForTests,
  setCompanionFeedEnabled,
  setCompanionSearchBarEnabled
} from '../shared/platform/companion/settings/companionNavPreferencesStore';
import { createResumeLibrary } from '../test/companionNavigationResume.testSupport';

import { initialCompanionNavigation } from './companionNavigationState';
import { ReadingLibraryShell } from './companionReadingPages.testSupport';

let library: Awaited<ReturnType<typeof createResumeLibrary>>;

beforeEach(async () => {
  resetCompanionNavPreferencesForTests();
  library = await createResumeLibrary();
  await saveCompanionNavigationResume(
    (await library.snapshot()).libraryScope!,
    JSON.stringify({ ...initialCompanionNavigation(true), activeAction: 'recent' })
  );
});

afterEach(async () => {
  cleanup();
  await library.close();
  resetCompanionNavPreferencesForTests();
});

it('opens Search from Browse and Directory inline triggers, focuses input, returns to origin, and leaves Settings search-free', async () => {
  render(<ReadingLibraryShell snapshot={await library.snapshot()} />);

  // Browse root shows inline search trigger and returns to Browse on back.
  const browseTrigger = await screen.findByTestId('companion-browse-search-trigger');
  fireEvent.click(browseTrigger);
  const input = await screen.findByTestId('companion-search-input');
  expect(document.activeElement).toBe(input);
  fireEvent.click(screen.getByTestId('companion-top-bar-back'));
  expect(await screen.findByTestId('companion-browse-search-trigger')).toBeVisible();

  // Directory root shows inline search trigger and returns to Directory on back.
  fireEvent.click(screen.getByTestId('companion-tab-shortcut'));
  const dirTrigger = await screen.findByTestId('companion-directory-search-trigger');
  fireEvent.click(dirTrigger);
  expect(document.activeElement).toBe(await screen.findByTestId('companion-search-input'));
  fireEvent.click(screen.getByTestId('companion-top-bar-back'));
  expect(await screen.findByTestId('companion-directory-search-trigger')).toBeVisible();

  // Settings has no inline search trigger.
  fireEvent.click(screen.getByTestId('companion-tab-settings'));
  expect(await screen.findByTestId('companion-settings-appearance')).toBeVisible();
  expect(screen.queryByTestId('companion-browse-search-trigger')).not.toBeVisible();
  expect(screen.queryByTestId('companion-directory-search-trigger')).not.toBeVisible();
  expect(screen.queryByTestId('companion-search-input')).not.toBeVisible();
});

it('defaults inline search triggers off when Feed is disabled, while allowing manual enable without conflict', async () => {
  render(<ReadingLibraryShell snapshot={await library.snapshot()} />);
  expect(await screen.findByTestId('companion-browse-search-trigger')).toBeVisible();

  await act(async () => {
    await setCompanionFeedEnabled(false);
  });
  expect(screen.getByTestId('companion-tab-search')).toBeVisible();
  expect(screen.queryByTestId('companion-browse-search-trigger')).not.toBeInTheDocument();

  await act(async () => {
    await setCompanionSearchBarEnabled('directory', true);
  });
  fireEvent.click(screen.getByTestId('companion-tab-shortcut'));
  expect(await screen.findByTestId('companion-directory-search-trigger')).toBeVisible();
  expect(screen.queryByTestId('companion-feed-entry')).not.toBeInTheDocument();
});
