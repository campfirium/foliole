// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../runtime/companionNativeSync.testSupport');
  return {
    Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false },
    registerPlugin: createCompanionNativeSyncStub
  };
});

import { createResumeLibrary } from '../../../../test/companionNavigationResume.testSupport';

import {
  COMPANION_NAV_PREFERENCES_SETTING_KEY,
  getResolvedCompanionNavPreferences,
  hydrateCompanionNavPreferences,
  resetCompanionNavPreferencesForTests,
  setCompanionFeedEnabled,
  setCompanionSearchBarEnabled
} from './companionNavPreferencesStore';

let library: Awaited<ReturnType<typeof createResumeLibrary>>;

beforeEach(async () => {
  resetCompanionNavPreferencesForTests();
  library = await createResumeLibrary();
});

afterEach(async () => {
  await library.close();
  resetCompanionNavPreferencesForTests();
});

it('persists Feed switch and per-page search bar choices in setting_records across hydration', async () => {
  await hydrateCompanionNavPreferences();
  expect(getResolvedCompanionNavPreferences()).toMatchObject({
    feedEnabled: true,
    showBrowseSearchBar: true,
    showDirectorySearchBar: true,
    showFeedSearchBar: true
  });

  await setCompanionSearchBarEnabled('directory', false);
  await setCompanionFeedEnabled(false);
  await setCompanionSearchBarEnabled('browse', true);

  const rows = library.database
    .prepare(`SELECT scope, form_factor, value_json FROM setting_records WHERE key = ?`)
    .all(COMPANION_NAV_PREFERENCES_SETTING_KEY) as { form_factor: string; scope: string; value_json: string }[];
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ form_factor: 'phone', scope: 'host' });

  // Simulate app restart by resetting in-memory store and rehydrating from the same SQLite database.
  resetCompanionNavPreferencesForTests();
  await hydrateCompanionNavPreferences();
  expect(getResolvedCompanionNavPreferences()).toMatchObject({
    feedEnabled: false,
    showBrowseSearchBar: true,
    showDirectorySearchBar: false,
    showFeedSearchBar: false
  });
});
