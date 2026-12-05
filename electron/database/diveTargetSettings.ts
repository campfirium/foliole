import { readDiveTarget, readDiveTargets } from '../../lib/core/database/diveTargets.js';
import { diveTargetKey, diveTargetSchema, type DiveTarget } from '../../lib/core/nodes/diveTarget.js';

import { openDatabaseConnection } from './connection.js';
import { listDives } from './diveRepository.js';
import { writeJsonSetting } from './settingsStore.js';

export function loadDiveTarget(diveId: string): DiveTarget | null {
  return readDiveTarget(openDatabaseConnection().driver, diveId);
}

export function listDiveTargets(): Record<string, DiveTarget> {
  return Object.fromEntries(readDiveTargets(openDatabaseConnection().driver));
}

export function saveDiveTarget(diveId: string, target: unknown, updatedAt = new Date().toISOString()): DiveTarget | null {
  const next = diveTargetSchema.nullable().parse(target);
  const { driver, sqlite } = openDatabaseConnection();
  if (!listDives(sqlite).some(dive => dive.id === diveId)) throw new Error('Dive not found');
  driver.transaction(transaction => writeJsonSetting(transaction, diveTargetKey(diveId), next, updatedAt));
  return next;
}
