export type CompanionNavSearchBarTarget = 'browse' | 'directory' | 'feed';

export type CompanionNavSearchBars = Record<CompanionNavSearchBarTarget, boolean | null>;

export type CompanionNavPreferences = {
  feedEnabled: boolean;
  searchBars: CompanionNavSearchBars;
};

export type ResolvedCompanionNavPreferences = {
  canDisableBrowseSearchBar: boolean;
  canDisableDirectorySearchBar: boolean;
  feedEnabled: boolean;
  showBrowseSearchBar: boolean;
  showDirectorySearchBar: boolean;
  showFeedSearchBar: boolean;
};

export const DEFAULT_COMPANION_NAV_PREFERENCES: CompanionNavPreferences = {
  feedEnabled: true,
  searchBars: { browse: null, directory: null, feed: null }
};

function parseNullableBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

/** Ensures at least one library search bar remains reachable when Feed replaces the Search tab. */
export function normalizeCompanionNavPreferences(input: CompanionNavPreferences): CompanionNavPreferences {
  const feedEnabled = input.feedEnabled !== false;
  let browse = parseNullableBoolean(input.searchBars.browse);
  const directory = parseNullableBoolean(input.searchBars.directory);
  const feed = parseNullableBoolean(input.searchBars.feed);
  if (feedEnabled && browse === false && directory === false) {
    browse = true;
  }
  return {
    feedEnabled,
    searchBars: { browse, directory, feed }
  };
}

export function parseCompanionNavPreferences(raw: unknown): CompanionNavPreferences {
  if (!raw || typeof raw !== 'object') return DEFAULT_COMPANION_NAV_PREFERENCES;
  const record = raw as Record<string, unknown>;
  const bars = record.searchBars && typeof record.searchBars === 'object'
    ? record.searchBars as Record<string, unknown>
    : {};
  return normalizeCompanionNavPreferences({
    feedEnabled: typeof record.feedEnabled === 'boolean' ? record.feedEnabled : true,
    searchBars: {
      browse: parseNullableBoolean(bars.browse),
      directory: parseNullableBoolean(bars.directory),
      feed: parseNullableBoolean(bars.feed)
    }
  });
}

export function resolveCompanionNavPreferences(
  preferences: CompanionNavPreferences
): ResolvedCompanionNavPreferences {
  const normalized = normalizeCompanionNavPreferences(preferences);
  const { feedEnabled, searchBars } = normalized;
  const showDirectorySearchBar = searchBars.directory ?? feedEnabled;
  const showBrowseSearchBar = searchBars.browse ?? feedEnabled;
  const showFeedSearchBar = feedEnabled && (searchBars.feed ?? true);
  return {
    feedEnabled,
    showDirectorySearchBar,
    showBrowseSearchBar,
    showFeedSearchBar,
    canDisableDirectorySearchBar: !feedEnabled || showBrowseSearchBar,
    canDisableBrowseSearchBar: !feedEnabled || showDirectorySearchBar
  };
}

export function setCompanionFeedEnabledPreference(
  current: CompanionNavPreferences,
  feedEnabled: boolean
): CompanionNavPreferences {
  return normalizeCompanionNavPreferences({ ...current, feedEnabled });
}

export function setCompanionSearchBarPreference(
  current: CompanionNavPreferences,
  target: CompanionNavSearchBarTarget,
  enabled: boolean
): CompanionNavPreferences {
  if (!enabled && current.feedEnabled && (target === 'browse' || target === 'directory')) {
    const resolved = resolveCompanionNavPreferences(current);
    const allowed = target === 'browse' ? resolved.canDisableBrowseSearchBar : resolved.canDisableDirectorySearchBar;
    if (!allowed) return current;
  }
  return normalizeCompanionNavPreferences({
    ...current,
    searchBars: { ...current.searchBars, [target]: enabled }
  });
}
