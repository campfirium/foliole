import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import {
  normalizeReadwiseSourceMode,
  normalizeReadwiseSourceModeConflict,
  READWISE_SOURCE_MODE_CONFLICT_KEY,
  READWISE_SOURCE_MODE_KEY,
  type ReadwiseSourceModeCompletion,
  type ReadwiseSourceMode
} from '../../lib/core/import/readwiseSourceMode.js';
import { READWISE_SOURCE_CUTOVER_COMPLETION_VERSION } from '../../lib/core/readwise/readwiseSourceCutover.js';

import { openDatabaseConnection } from './connection.js';
import { loadReadwiseSourceCutover } from './readwiseSourceCutover.js';
import { loadJsonSetting, writeJsonSetting } from './settingsStore.js';

// Written by earlier versions. Finished migration with imports turned off is now simply a paused API.
const RETIRED_CONFLICT = 'completion_conflicts_with_mode';

export interface ReadwiseSourceModeState {
  completion: ReadwiseSourceModeCompletion | null;
  conflictReasons: string[];
  mode: ReadwiseSourceMode;
}

export function ensureReadwiseSourceModeInitialized() {
  if (loadJsonSetting(READWISE_SOURCE_MODE_KEY) !== null) return;
  const driver = openDatabaseConnection().driver;
  driver.transaction((tx) => writeMode(tx, 'off'));
}

/** Names one finished migration, so two computers can tell whether they hold the same one. */
export function loadReadwiseCompletionId() {
  const cutover = loadReadwiseSourceCutover();
  return cutover?.version === 2 && cutover.status === 'api'
    && cutover.completionVersion === READWISE_SOURCE_CUTOVER_COMPLETION_VERSION
    ? `${cutover.batchId ?? ''}|${cutover.completedAt}` : null;
}

export function loadReadwiseSourceModeState(): ReadwiseSourceModeState {
  const setting = normalizeReadwiseSourceMode(loadJsonSetting(READWISE_SOURCE_MODE_KEY));
  const storedConflict = normalizeReadwiseSourceModeConflict(
    loadJsonSetting(READWISE_SOURCE_MODE_CONFLICT_KEY)
  );
  const reasons = new Set(storedConflict?.reasons.filter((reason) => reason !== RETIRED_CONFLICT) ?? []);
  const cutover = loadReadwiseSourceCutover();
  const complete = cutover?.version === 2 && cutover.status === 'api'
    && cutover.completionVersion === READWISE_SOURCE_CUTOVER_COMPLETION_VERSION;
  // The migration journal is the original record; the mode setting only carries a copy of it.
  const completion = complete ? {
    batchId: cutover.batchId ?? null,
    completedAt: cutover.completedAt,
    sourceHost: cutover.sourceHost,
    startedAt: cutover.startedAt
  } : null;
  const copyMatches = completion && setting.completion
    && setting.completion.completedAt === completion.completedAt
    && setting.completion.startedAt === completion.startedAt
    && setting.completion.sourceHost === completion.sourceHost
    && setting.completion.batchId === completion.batchId;
  if (setting.mode === 'api') {
    if (!copyMatches) reasons.add('api_without_completion_proof');
    if (cutover?.status === 'migration-in-progress') reasons.add('migration_conflicts_with_mode');
  }
  return {
    completion: setting.mode === 'off' || copyMatches ? completion : null,
    conflictReasons: [...reasons].sort(),
    mode: setting.mode
  };
}

export function saveReadwiseSourceMode(mode: ReadwiseSourceMode, now = new Date().toISOString()) {
  const current = loadReadwiseSourceModeState();
  openDatabaseConnection().driver.transaction((driver) => writeReadwiseSourceModeSelection(
    driver, current, mode, now
  ));
  return loadReadwiseSourceModeState();
}

export function writeReadwiseSourceModeSelection(
  driver: DatabaseDriver,
  current: ReadwiseSourceModeState,
  mode: ReadwiseSourceMode,
  now = new Date().toISOString()
) {
  if (current.conflictReasons.length > 0) throw new Error('readwise_source_mode_conflict');
  writeMode(driver, mode, now, current.completion ?? undefined);
  if (loadJsonSetting(READWISE_SOURCE_MODE_CONFLICT_KEY) !== null) {
    writeJsonSetting(driver, READWISE_SOURCE_MODE_CONFLICT_KEY, { reasons: [], version: 1 }, now);
  }
}

export function writeReadwiseSourceMode(
  driver: DatabaseDriver,
  mode: ReadwiseSourceMode,
  now = new Date().toISOString(),
  completion?: ReadwiseSourceModeCompletion
) {
  writeMode(driver, mode, now, completion);
}

function writeMode(
  driver: DatabaseDriver,
  mode: ReadwiseSourceMode,
  now = new Date().toISOString(),
  completion?: ReadwiseSourceModeCompletion
) {
  if (mode === 'api' && !completion) throw new Error('readwise_source_mode_completion_required');
  writeJsonSetting(driver, READWISE_SOURCE_MODE_KEY, {
    ...(completion ? { completion } : {}), mode, version: 1
  }, now);
}
