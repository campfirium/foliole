import { describe, expect, it } from 'vitest';

import {
  buildCompanionTabConfig,
  COMPANION_SECONDARY_DESTINATIONS,
  DEFAULT_COMPANION_TAB_CONFIG,
  resolveCompanionTabs
} from './CompanionTabsConfig';

describe('CompanionTabsConfig', () => {
  it('resolves the default companion tabs with Feed in slot 4', () => {
    expect(resolveCompanionTabs().map((tab) => tab.labelKey)).toEqual([
      'companion.tabs.shortcut.directory',
      'companion.tabs.browse',
      'companion.tabs.learn',
      'desktop.feed.title',
      'companion.tabs.settings'
    ]);
  });

  it('switches slot 4 back to Search when Feed is disabled', () => {
    expect(resolveCompanionTabs(buildCompanionTabConfig(false)).map((tab) => tab.labelKey)).toEqual([
      'companion.tabs.shortcut.directory',
      'companion.tabs.browse',
      'companion.tabs.learn',
      'companion.tabs.search',
      'companion.tabs.settings'
    ]);
  });

  it('keeps secondary destinations in a registry outside the tab bar', () => {
    expect(COMPANION_SECONDARY_DESTINATIONS.map((destination) => destination.id)).toEqual([
      'directory',
      'sync',
      'tabs',
      'syncActivity',
      'syncConnection',
    ]);
    expect(DEFAULT_COMPANION_TAB_CONFIG.shortcut).toEqual({
      destinationId: 'directory',
      enabled: true
    });
  });
});
