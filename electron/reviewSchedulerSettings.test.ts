// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-review-settings-tests';

vi.mock('./ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from './database/connection.js';
import { initializeDatabase } from './database/migrate.js';
import {
  DEFAULT_REVIEW_SCHEDULER_SETTINGS,
  createReviewSchedulerParameters,
  getReviewSchedulerVersion,
  loadReviewSchedulerSettings,
  normalizeReviewSchedulerSettings,
  saveReviewSchedulerSettings
} from './reviewSchedulerSettings.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-review-settings-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('persists normalized review scheduler settings into sqlite settings table', () => {
  const saved = saveReviewSchedulerSettings({
    desiredRetention: 0.8,
    maximumIntervalDays: 180,
    newDayStartsAtHour: 6,
    enableShortTerm: true,
    pushQueue: {
      priorityRatio: 7,
      queueMixRatio: { reading: 2, fsrs: 4 },
      readingIntervalGrowthFactorRange: { min: 1.08, max: 1.42 }
    }
  });

  expect(saved).toMatchObject({
    algorithm: DEFAULT_REVIEW_SCHEDULER_SETTINGS.algorithm,
    desiredRetention: 0.8,
    maximumIntervalDays: 180,
    newDayStartsAtHour: 6,
    enableShortTerm: true,
    pushQueue: {
      defaultPriority: 5,
      priorityRatio: 7,
      queueMixRatio: { reading: 2, fsrs: 4 },
      readingInitialIntervalMs: 24 * 60 * 60 * 1000,
      readingIntervalGrowthFactorRange: { min: 1.08, max: 1.42 }
    }
  });
  expect(loadReviewSchedulerSettings()).toMatchObject({
    desiredRetention: 0.8,
    maximumIntervalDays: 180,
    enableShortTerm: true,
    pushQueue: {
      priorityRatio: 7,
      queueMixRatio: { reading: 2, fsrs: 4 },
      readingIntervalGrowthFactorRange: { min: 1.08, max: 1.42 }
    }
  });
});

it('clamps malformed desired retention values back into supported range', () => {
  const saved = saveReviewSchedulerSettings({ desiredRetention: 0.2 });
  expect(saved.desiredRetention).toBe(0.2);
});

it('accepts low but still valid desired retention values', () => {
  const saved = saveReviewSchedulerSettings({ desiredRetention: 0.01 });
  expect(saved.desiredRetention).toBe(0.01);
});

it('keeps interval fuzz built in even when legacy settings disabled it', () => {
  const normalized = normalizeReviewSchedulerSettings({
    ...DEFAULT_REVIEW_SCHEDULER_SETTINGS,
    enableFuzz: false
  });

  expect('enableFuzz' in normalized).toBe(false);
  expect(createReviewSchedulerParameters(normalized).enableFuzz).toBe(true);
  expect(getReviewSchedulerVersion(normalized)).not.toContain('fz=');
});

it('preserves existing non-updated scheduler settings on partial save', () => {
  saveReviewSchedulerSettings({
    desiredRetention: 0.87,
    maximumIntervalDays: 240,
    enableShortTerm: true,
    pushQueue: {
      priorityRatio: 6,
      queueMixRatio: { reading: 2, fsrs: 6 },
      readingIntervalGrowthFactorRange: { min: 1.09, max: 1.47 }
    },
    updatedAt: '2026-03-14T00:00:00.000Z'
  });

  const saved = saveReviewSchedulerSettings({
    desiredRetention: 0.84,
    pushQueue: {
      readingIntervalGrowthFactorRange: { min: 1.12 }
    },
    updatedAt: '2026-03-14T01:00:00.000Z'
  });

  expect(saved).toMatchObject({
    desiredRetention: 0.84,
    maximumIntervalDays: 240,
    enableShortTerm: true,
    pushQueue: {
      priorityRatio: 6,
      queueMixRatio: { reading: 2, fsrs: 6 },
      readingIntervalGrowthFactorRange: { min: 1.12, max: 1.47 }
    },
    updatedAt: '2026-03-14T01:00:00.000Z'
  });
});

it('restores push queue settings after save and database restart', () => {
  saveReviewSchedulerSettings({
    desiredRetention: 0.82,
    pushQueue: {
      defaultPriority: 3,
      priorityRatio: 8,
      queueMixRatio: { reading: 3, fsrs: 5 },
      readingInitialIntervalMs: 2 * 24 * 60 * 60 * 1000,
      readingIntervalGrowthFactorRange: { min: 1.07, max: 1.39 }
    },
    updatedAt: '2026-03-14T02:00:00.000Z'
  });

  closeDatabaseConnection();
  initializeDatabase();

  expect(loadReviewSchedulerSettings()).toMatchObject({
    desiredRetention: 0.82,
    pushQueue: {
      defaultPriority: 3,
      priorityRatio: 8,
      queueMixRatio: { reading: 3, fsrs: 5 },
      readingInitialIntervalMs: 2 * 24 * 60 * 60 * 1000,
      readingIntervalGrowthFactorRange: { min: 1.07, max: 1.39 }
    },
    updatedAt: '2026-03-14T02:00:00.000Z'
  });
});

it('keeps new item balancing after restart and unrelated partial saves', () => {
  expect(loadReviewSchedulerSettings().newItemLoadBalancingDays).toBe(7);
  saveReviewSchedulerSettings({ newItemLoadBalancingDays: 99 });
  saveReviewSchedulerSettings({ desiredRetention: 0.85 });
  closeDatabaseConnection();
  initializeDatabase();
  expect(loadReviewSchedulerSettings().newItemLoadBalancingDays).toBe(99);
  saveReviewSchedulerSettings({ newItemLoadBalancingDays: 1 });
  expect(loadReviewSchedulerSettings().newItemLoadBalancingDays).toBe(1);
});

it('normalizes balancing days to whole numbers within one to ninety-nine', () => {
  for (const [input, expected] of [[0, 1], [100, 99], [3.6, 4], [NaN, 7]]) {
    expect(normalizeReviewSchedulerSettings({ newItemLoadBalancingDays: input }).newItemLoadBalancingDays).toBe(expected);
  }
});

it('shows a phone\'s newer change and keeps it through a later save', () => {
  saveReviewSchedulerSettings({ desiredRetention: 0.95, updatedAt: '2026-03-14T00:00:00.000Z' });
  openDatabaseConnection().driver.execute(`INSERT INTO setting_records
    (scope, platform, form_factor, host_name, key, value_json, content_hash, updated_at)
    VALUES ('user_space', 'ios', 'phone', '*', 'review_scheduler_settings', '{"desiredRetention":0.8}', 'phone', ?)`,
  ['2026-03-14T01:00:00.000Z']);

  expect(loadReviewSchedulerSettings().desiredRetention).toBe(0.8);
  expect(saveReviewSchedulerSettings({ maximumIntervalDays: 90 })).toMatchObject({ desiredRetention: 0.8 });
});
