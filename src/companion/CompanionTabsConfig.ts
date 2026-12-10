import {
  Activity,
  Library,
  List,
  PanelBottom,
  RefreshCw,
  Route,
  Rss,
  Search,
  SlidersHorizontal,
  Unplug
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { TranslationKey } from '../shared/localization/translations';

export type CompanionTabAction = 'review' | 'recent' | 'feed' | 'search' | 'more';
export type CompanionPrimaryTabId = 'browse' | 'learn' | 'feed' | 'search' | 'settings';
export type CompanionSecondaryDestinationId =
  | 'directory'
  | 'sync'
  | 'tabs'
  | 'syncActivity'
  | 'syncConnection';

export type CompanionTabSlotId = CompanionPrimaryTabId | 'shortcut';

export type CompanionSecondaryDestination = {
  icon: LucideIcon;
  id: CompanionSecondaryDestinationId;
  labelKey: TranslationKey;
  parentTab: CompanionPrimaryTabId;
};

export type CompanionTabConfig = {
  orderedTabIds: CompanionTabSlotId[];
  shortcut: {
    destinationId: CompanionSecondaryDestinationId;
    enabled: boolean;
  };
};

export type CompanionResolvedTab = {
  action?: CompanionTabAction;
  destinationId?: CompanionSecondaryDestinationId;
  icon: LucideIcon;
  id: CompanionTabSlotId;
  labelKey: TranslationKey;
  parentAction: CompanionTabAction;
};

const PRIMARY_TABS: Record<CompanionPrimaryTabId, Omit<CompanionResolvedTab, 'id'>> = {
  browse: { action: 'recent', icon: List, labelKey: 'companion.tabs.browse', parentAction: 'recent' },
  learn: { action: 'review', icon: Route, labelKey: 'companion.tabs.learn', parentAction: 'review' },
  feed: { action: 'feed', icon: Rss, labelKey: 'desktop.feed.title', parentAction: 'feed' },
  search: { action: 'search', icon: Search, labelKey: 'companion.tabs.search', parentAction: 'search' },
  settings: { action: 'more', icon: SlidersHorizontal, labelKey: 'companion.tabs.settings', parentAction: 'more' }
};

const PRIMARY_ACTION_BY_TAB_ID: Record<CompanionPrimaryTabId, CompanionTabAction> = {
  browse: 'recent',
  learn: 'review',
  feed: 'feed',
  search: 'search',
  settings: 'more'
};

export const COMPANION_SECONDARY_DESTINATIONS: CompanionSecondaryDestination[] = [
  { icon: Library, id: 'directory', labelKey: 'companion.tabs.shortcut.directory', parentTab: 'browse' },
  { icon: RefreshCw, id: 'sync', labelKey: 'companion.tabs.shortcut.sync', parentTab: 'settings' },
  { icon: PanelBottom, id: 'tabs', labelKey: 'companion.tabs.shortcut.tabs', parentTab: 'settings' },
  { icon: Activity, id: 'syncActivity', labelKey: 'companion.tabs.shortcut.syncActivity', parentTab: 'settings' },
  { icon: Unplug, id: 'syncConnection', labelKey: 'companion.tabs.shortcut.syncConnection', parentTab: 'settings' },
];

export function buildCompanionTabConfig(feedEnabled: boolean): CompanionTabConfig {
  return {
    orderedTabIds: ['shortcut', 'browse', 'learn', feedEnabled ? 'feed' : 'search', 'settings'],
    shortcut: {
      destinationId: 'directory',
      enabled: true
    }
  };
}

export const DEFAULT_COMPANION_TAB_CONFIG: CompanionTabConfig = buildCompanionTabConfig(true);

export function findCompanionSecondaryDestination(id: CompanionSecondaryDestinationId) {
  return COMPANION_SECONDARY_DESTINATIONS.find((destination) => destination.id === id) ?? null;
}

export function resolveCompanionTabs(config: CompanionTabConfig = DEFAULT_COMPANION_TAB_CONFIG): CompanionResolvedTab[] {
  const tabs: CompanionResolvedTab[] = [];
  for (const tabId of config.orderedTabIds) {
    if (tabId === 'shortcut') {
      if (!config.shortcut.enabled) continue;
      const destination = findCompanionSecondaryDestination(config.shortcut.destinationId);
      if (!destination) continue;
      tabs.push({
        destinationId: destination.id,
        icon: destination.icon,
        id: 'shortcut',
        labelKey: destination.labelKey,
        parentAction: PRIMARY_ACTION_BY_TAB_ID[destination.parentTab]
      });
      continue;
    }
    tabs.push({ id: tabId, ...PRIMARY_TABS[tabId] });
  }
  return tabs;
}
