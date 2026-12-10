import { useMemo } from 'react';

import { useCompanionNavPreferences } from '../shared/platform/companion/settings/companionNavPreferencesStore';

import {
  buildCompanionTabConfig,
  type CompanionTabConfig
} from './CompanionTabsConfig';

export function normalizeCompanionTabConfig(feedEnabled = true): CompanionTabConfig {
  return buildCompanionTabConfig(feedEnabled);
}

export function useCompanionTabsConfig() {
  const { feedEnabled } = useCompanionNavPreferences();
  const config = useMemo(() => buildCompanionTabConfig(feedEnabled), [feedEnabled]);

  return {
    config,
    setConfig: () => undefined
  };
}
