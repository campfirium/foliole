import { useSyncExternalStore } from 'react';

import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { getCompanionRuntimeCapability, hasCompanionLocalDatabase } from '../../companionRuntimeCapabilities';
import { getCompanionReadingScope } from '../reading/companionReadingScope';
import { readIosCompanionDatabase, writeIosCompanionDatabase } from '../runtime/iosCompanionActiveDatabase';
import { saveIosSettingWithDb } from '../runtime/iosCompanionActiveDatabaseWrites';
import { iosCompanionHostName } from '../runtime/iosCompanionMutationState';
import { runCompanionSyncMutationTask } from '../sync/mutation/companionSyncMutationRevision';

import {
  DEFAULT_COMPANION_NAV_PREFERENCES,
  parseCompanionNavPreferences,
  resolveCompanionNavPreferences,
  setCompanionFeedEnabledPreference,
  setCompanionSearchBarPreference,
  type CompanionNavPreferences,
  type CompanionNavSearchBarTarget,
  type ResolvedCompanionNavPreferences
} from './companionNavPreferencesModel';

/**
 * This phone's Feed bottom-tab switch and per-page inline search bar choices.
 * Stored in the library database (scope='host', form_factor='phone') so force-stop on Android keeps it.
 */
export const COMPANION_NAV_PREFERENCES_SETTING_KEY = 'companion_navigation_preferences';
const PHONE_FORM_FACTOR = 'phone';
const listeners = new Set<() => void>();
let currentPreferences: CompanionNavPreferences = DEFAULT_COMPANION_NAV_PREFERENCES;
let currentResolved: ResolvedCompanionNavPreferences = resolveCompanionNavPreferences(DEFAULT_COMPANION_NAV_PREFERENCES);
let pendingSave: Promise<unknown> = Promise.resolve();

function publish(next: CompanionNavPreferences) {
  const same = next.feedEnabled === currentPreferences.feedEnabled
    && next.searchBars.browse === currentPreferences.searchBars.browse
    && next.searchBars.directory === currentPreferences.searchBars.directory
    && next.searchBars.feed === currentPreferences.searchBars.feed;
  if (same) return;
  currentPreferences = next;
  currentResolved = resolveCompanionNavPreferences(next);
  listeners.forEach(listener => listener());
}

function hasDatabase() {
  return hasCompanionLocalDatabase(getCompanionRuntimeCapability());
}

async function readStoredPreferences(db: DbPort): Promise<CompanionNavPreferences | undefined> {
  const hostName = await iosCompanionHostName(db);
  const [row] = await db.query<{ value_json: string }>(
    `SELECT value_json FROM setting_records WHERE key = ? AND scope = 'host' AND form_factor = ? AND host_name = ?
      AND deleted_at IS NULL ORDER BY updated_at DESC, content_hash DESC LIMIT 1`,
    [COMPANION_NAV_PREFERENCES_SETTING_KEY, PHONE_FORM_FACTOR, hostName]
  );
  if (!row) return undefined;
  try {
    return parseCompanionNavPreferences(JSON.parse(row.value_json));
  } catch {
    return DEFAULT_COMPANION_NAV_PREFERENCES;
  }
}

function savePreferences(db: DbPort, value: CompanionNavPreferences) {
  return saveIosSettingWithDb(db, {
    form_factor: PHONE_FORM_FACTOR,
    key: COMPANION_NAV_PREFERENCES_SETTING_KEY,
    scope: 'host',
    value_json: JSON.stringify(value)
  });
}

function persist(next: CompanionNavPreferences) {
  publish(next);
  if (!hasDatabase()) return pendingSave;
  pendingSave = pendingSave
    .catch(() => undefined)
    .then(() => runCompanionSyncMutationTask(
      () => writeIosCompanionDatabase(db => db.transaction(tx => savePreferences(tx, next)), { kind: 'business' }),
      { kind: 'nodes', nodeIds: [] }
    ))
    .catch((error: unknown) => console.warn('[companion-nav-preferences] save failed', error));
  return pendingSave;
}

export async function hydrateCompanionNavPreferences() {
  if (!hasDatabase()) return currentPreferences;
  const scope = getCompanionReadingScope();
  await pendingSave.catch(() => undefined);
  if (scope !== getCompanionReadingScope()) return currentPreferences;
  const stored = await readIosCompanionDatabase(readStoredPreferences);
  if (scope === getCompanionReadingScope()) publish(stored ?? DEFAULT_COMPANION_NAV_PREFERENCES);
  return currentPreferences;
}

export function getCompanionNavPreferences(): CompanionNavPreferences {
  return currentPreferences;
}

export function getResolvedCompanionNavPreferences(): ResolvedCompanionNavPreferences {
  return currentResolved;
}

export function setCompanionFeedEnabled(enabled: boolean) {
  return persist(setCompanionFeedEnabledPreference(currentPreferences, enabled));
}

export function setCompanionSearchBarEnabled(target: CompanionNavSearchBarTarget, enabled: boolean) {
  return persist(setCompanionSearchBarPreference(currentPreferences, target, enabled));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useCompanionNavPreferences(): ResolvedCompanionNavPreferences {
  return useSyncExternalStore(subscribe, getResolvedCompanionNavPreferences, getResolvedCompanionNavPreferences);
}

export function resetCompanionNavPreferencesForTests() {
  currentPreferences = DEFAULT_COMPANION_NAV_PREFERENCES;
  currentResolved = resolveCompanionNavPreferences(DEFAULT_COMPANION_NAV_PREFERENCES);
  pendingSave = Promise.resolve();
  listeners.clear();
}
