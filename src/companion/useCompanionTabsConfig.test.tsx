import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  resetCompanionNavPreferencesForTests,
  setCompanionFeedEnabled
} from '../shared/platform/companion/settings/companionNavPreferencesStore';

import { normalizeCompanionTabConfig, useCompanionTabsConfig } from './useCompanionTabsConfig';

afterEach(() => {
  resetCompanionNavPreferencesForTests();
});

describe('useCompanionTabsConfig', () => {
  it('normalizes config with Feed by default and Search when Feed is disabled', () => {
    expect(normalizeCompanionTabConfig(true)).toEqual({
      orderedTabIds: ['shortcut', 'browse', 'learn', 'feed', 'settings'],
      shortcut: { destinationId: 'directory', enabled: true }
    });
    expect(normalizeCompanionTabConfig(false)).toEqual({
      orderedTabIds: ['shortcut', 'browse', 'learn', 'search', 'settings'],
      shortcut: { destinationId: 'directory', enabled: true }
    });
  });

  it('reactively swaps slot 4 between Feed and Search when Feed preference changes', async () => {
    const { result } = renderHook(() => useCompanionTabsConfig());
    expect(result.current.config.orderedTabIds).toEqual(['shortcut', 'browse', 'learn', 'feed', 'settings']);

    await act(async () => {
      await setCompanionFeedEnabled(false);
    });
    expect(result.current.config.orderedTabIds).toEqual(['shortcut', 'browse', 'learn', 'search', 'settings']);
  });
});
