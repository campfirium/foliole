import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import {
  getWhitelistedLocalStorageItem,
  RUNTIME_APP_SETTINGS_SAVED_EVENT,
  saveWhitelistedLocalStorageItem
} from '../../../shared/platform/storage';
import { onMainWindowResized, queryWindowSidebarLayoutMetrics } from '../../../shared/platform/windowControls';

import {
  defaultSidebarTiers, parseSidebarTiers, selectSidebarTier, type SidebarSide, type SidebarTier
} from './sidebarLayoutTiers';

/** The library and Feed are two surfaces: each keeps its own tiers, so resizing one never moves the other. */
export type SidebarScope = 'library' | 'feed';

const key = APP_SETTINGS_STORAGE_KEYS.sidebarLayoutTiers;
const feedKey = APP_SETTINGS_STORAGE_KEYS.feedSidebarLayoutTiers;
const changeEvent = 'foliole:sidebar-layout-tiers-changed';
const events = [changeEvent, 'storage', RUNTIME_APP_SETTINGS_SAVED_EVENT];

function subscribe(listener: () => void) {
  events.forEach(event => window.addEventListener(event, listener));
  return () => events.forEach(event => window.removeEventListener(event, listener));
}

function readPreference() {
  return getWhitelistedLocalStorageItem(key);
}

/** Feed's two left columns by default: the subscription tree, and 400px of posts beside it. */
export const FEED_FOLDER_WIDTH_DEFAULT = 250;
export const FEED_LIST_WIDTH_DEFAULT = FEED_FOLDER_WIDTH_DEFAULT + 400;
const FEED_LEFT_PERCENT_MAX = 45;

/** Tiers keep widths as a share of the window; this is Feed's default left width as that share. */
function withFeedLeftDefault(tier: SidebarTier): SidebarTier {
  const bodyWidth = window.innerWidth - 40;
  if (tier.left.mode !== 'dock' || bodyWidth <= 0) return tier;
  return { ...tier, left: { ...tier.left, width: Math.min(FEED_LEFT_PERCENT_MAX, 100 * FEED_LIST_WIDTH_DEFAULT / bodyWidth) } };
}

/** Until Feed has tiers of its own it starts from the library's, with Feed's left width and the right sidebar closed. */
function seedFeedTiers(libraryRaw: string | null) {
  const tiers = parseSidebarTiers(libraryRaw);
  if (!tiers) return null;
  return JSON.stringify(tiers.map(withFeedLeftDefault).map(tier => tier.right.mode === 'dock'
    ? { ...tier, right: { ...tier.right, mode: 'closed' } }
    : tier));
}

function readScopedPreference(scope: SidebarScope) {
  if (scope === 'library') return readPreference();
  return getWhitelistedLocalStorageItem(feedKey) ?? seedFeedTiers(readPreference());
}

export function useSavedSidebarTiers(scope: SidebarScope = 'library') {
  const raw = useSyncExternalStore(subscribe, () => readScopedPreference(scope), () => null);
  return useMemo(() => parseSidebarTiers(raw), [raw]);
}

export async function saveSidebarTiers(tiers: SidebarTier[], scope: SidebarScope = 'library') {
  const persisted = saveWhitelistedLocalStorageItem(scope === 'feed' ? feedKey : key, JSON.stringify(tiers));
  window.dispatchEvent(new Event(changeEvent));
  return persisted;
}

export function initializeSidebarTiers(percent: number, previous: Pick<SidebarTier, SidebarSide>) {
  if (readPreference() !== null) return;
  const { listCollapsed, listWidth, rightSidebarCollapsed, rightSidebarWidth } = APP_SETTINGS_STORAGE_KEYS;
  const hasPreviousLayout = [listCollapsed, listWidth, rightSidebarCollapsed, rightSidebarWidth]
    .some(key => getWhitelistedLocalStorageItem(key) !== null);
  const active = selectSidebarTier(defaultSidebarTiers, percent);
  const tiers = hasPreviousLayout
    ? defaultSidebarTiers.map(tier => tier === active ? { ...tier, ...previous } : tier)
    : defaultSidebarTiers;
  void saveSidebarTiers(tiers);
}

export function saveSidebarTierWidth(id: string, side: SidebarSide, width: number, scope: SidebarScope = 'library') {
  const current = parseSidebarTiers(readScopedPreference(scope));
  if (!current?.some(tier => tier.id === id)) return;
  void saveSidebarTiers(current.map(tier =>
    tier.id === id ? { ...tier, [side]: { ...tier[side], width } } : tier
  ), scope);
}

export function resetSidebarTierWidths(id: string, percent: number, scope: SidebarScope = 'library') {
  const current = parseSidebarTiers(readScopedPreference(scope));
  const defaults = selectSidebarTier(defaultSidebarTiers, percent);
  if (!current?.some(tier => tier.id === id) || !defaults) return;
  const leftDefault = (scope === 'feed' ? withFeedLeftDefault(defaults) : defaults).left.width;
  void saveSidebarTiers(current.map(tier => tier.id === id ? {
    ...tier,
    left: { ...tier.left, width: leftDefault },
    right: { ...tier.right, width: defaults.right.width }
  } : tier), scope);
}

export function useSidebarLayoutWindowPercent() {
  const [percent, setPercent] = useState<number | null>(null);
  useEffect(() => {
    let mounted = true;
    let revision = 0;
    const refresh = async () => {
      const request = ++revision;
      const metrics = await queryWindowSidebarLayoutMetrics().catch(() => null);
      if (!mounted || request !== revision) return;
      setPercent(metrics ? 100 * metrics.windowWidth / metrics.workAreaWidth : null);
    };
    const subscription = onMainWindowResized(() => { void refresh(); });
    void refresh();
    return () => {
      mounted = false;
      void subscription.then(unlisten => unlisten?.());
    };
  }, []);
  return percent;
}
