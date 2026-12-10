import { describe, expect, it } from 'vitest';

import {
  DEFAULT_COMPANION_NAV_PREFERENCES,
  parseCompanionNavPreferences,
  resolveCompanionNavPreferences,
  setCompanionFeedEnabledPreference,
  setCompanionSearchBarPreference
} from './companionNavPreferencesModel';

describe('companionNavPreferencesModel', () => {
  it('enables Feed and all three inline search bars by default', () => {
    expect(resolveCompanionNavPreferences(DEFAULT_COMPANION_NAV_PREFERENCES)).toEqual({
      canDisableBrowseSearchBar: true,
      canDisableDirectorySearchBar: true,
      feedEnabled: true,
      showBrowseSearchBar: true,
      showDirectorySearchBar: true,
      showFeedSearchBar: true
    });
  });

  it('defaults library inline search bars to off when Feed is disabled, while still allowing manual overrides', () => {
    const disabled = setCompanionFeedEnabledPreference(DEFAULT_COMPANION_NAV_PREFERENCES, false);
    expect(resolveCompanionNavPreferences(disabled)).toEqual({
      canDisableBrowseSearchBar: true,
      canDisableDirectorySearchBar: true,
      feedEnabled: false,
      showBrowseSearchBar: false,
      showDirectorySearchBar: false,
      showFeedSearchBar: false
    });

    const withDirSearch = setCompanionSearchBarPreference(disabled, 'directory', true);
    expect(resolveCompanionNavPreferences(withDirSearch)).toMatchObject({
      feedEnabled: false,
      showBrowseSearchBar: false,
      showDirectorySearchBar: true,
      showFeedSearchBar: false
    });
  });

  it('prevents disabling the last remaining library search bar while Feed replaces the Search tab', () => {
    const noDir = setCompanionSearchBarPreference(DEFAULT_COMPANION_NAV_PREFERENCES, 'directory', false);
    expect(resolveCompanionNavPreferences(noDir)).toMatchObject({
      canDisableBrowseSearchBar: false,
      canDisableDirectorySearchBar: true,
      showBrowseSearchBar: true,
      showDirectorySearchBar: false
    });

    const attemptBothOff = setCompanionSearchBarPreference(noDir, 'browse', false);
    expect(resolveCompanionNavPreferences(attemptBothOff)).toMatchObject({
      showBrowseSearchBar: true,
      showDirectorySearchBar: false
    });
  });

  it('recovers if stored data ever had both library search bars disabled while Feed is enabled', () => {
    const parsed = parseCompanionNavPreferences({
      feedEnabled: true,
      searchBars: { browse: false, directory: false, feed: false }
    });
    expect(resolveCompanionNavPreferences(parsed)).toMatchObject({
      showBrowseSearchBar: true,
      showDirectorySearchBar: false,
      showFeedSearchBar: false
    });
  });
});
