import { parseReviewSchedulerSettingsRow, REVIEW_SCHEDULER_SETTINGS_SQL }
  from '../lib/core/database/reviewProjection.js';
import {
  DEFAULT_REVIEW_SCHEDULER_SETTINGS,
  createReviewSchedulerParameters,
  getReviewSchedulerVersion,
  mergeReviewSchedulerSettingsPatch,
  normalizeReviewSchedulerSettings,
  type ReviewSchedulerSettings,
  type ReviewSchedulerSettingsSavePatch
} from '../lib/core/review/settings.js';

import { openDatabaseConnection } from './database/connection.js';
import { saveJsonSetting } from './database/settingsStore.js';

const settingsListeners = new Set<(hour: number) => void>();

export function subscribeReviewDayBoundary(handler: (hour: number) => void) {
  settingsListeners.add(handler);
  return () => { settingsListeners.delete(handler); };
}

const REVIEW_SCHEDULER_SETTINGS_KEY = 'review_scheduler_settings';

/** The latest record from any platform, as scheduling reads it; a phone's change never reaches `settings`. */
export function loadReviewSchedulerSettings(): ReviewSchedulerSettings {
  return parseReviewSchedulerSettingsRow(openDatabaseConnection().driver.queryOne(REVIEW_SCHEDULER_SETTINGS_SQL));
}

export function saveReviewSchedulerSettings(
  settings: ReviewSchedulerSettingsSavePatch & { updatedAt?: string | undefined }
): ReviewSchedulerSettings {
  const now = settings.updatedAt ?? new Date().toISOString();
  const current = loadReviewSchedulerSettings();
  const normalized = mergeReviewSchedulerSettingsPatch(current, { ...settings, updatedAt: now });
  saveJsonSetting(REVIEW_SCHEDULER_SETTINGS_KEY, normalized, now);
  if (current.newDayStartsAtHour !== normalized.newDayStartsAtHour) {
    for (const handler of settingsListeners) handler(normalized.newDayStartsAtHour);
  }
  return normalized;
}

export {
  DEFAULT_REVIEW_SCHEDULER_SETTINGS,
  createReviewSchedulerParameters,
  getReviewSchedulerVersion,
  normalizeReviewSchedulerSettings
};
