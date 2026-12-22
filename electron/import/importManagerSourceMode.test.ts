// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-import-manager-source-mode-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';

import { loadImportManagerSettings, saveImportManagerSettings } from './importManagerSettings.js';

const COMPLETION = {
  batchId: 'batch-1', completedAt: 'done', sourceHost: 'This Mac', startedAt: 'start'
};
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-import-source-mode-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('does not let a historical cutover override the library source mode', () => {
  saveJsonSetting('readwise_source_cutover', {
    completedAt: '2026-09-08T00:00:00.000Z', migratedCount: 12,
    sourceHost: 'This Mac', unmatchedCount: 0, version: 1
  });

  const saved = saveImportManagerSettings({ readwiseSourceMode: 'off' });
  expect(saved.readwiseSourceMode).toBe('off');
  expect(loadImportManagerSettings()).toMatchObject({
    readwiseSourceMode: 'off',
    readwiseSourceModeConflict: []
  });
});

it('keeps completion proof while API mode is disabled and enables it again without migration', () => {
  const completion = {
    batchId: 'batch-1', completedAt: 'done', sourceHost: 'This Mac', startedAt: 'start'
  };
  saveJsonSetting('readwise_source_cutover_v2', {
    annotations: [], batchId: completion.batchId, cohortDocumentIds: [],
    completedAt: completion.completedAt, completionVersion: 7, documents: [], phase: null,
    retiredNodeIds: [], sourceHost: completion.sourceHost, startedAt: completion.startedAt,
    status: 'api', version: 2
  });
  saveJsonSetting('readwise_source_mode', { completion, mode: 'api', version: 1 });

  const disabled = saveImportManagerSettings({
    ...loadImportManagerSettings(), readwiseSourceMode: 'off'
  });
  expect(disabled).toMatchObject({
    readwiseApiMigrationCompleted: true, readwiseSourceMode: 'off'
  });
  expect(loadImportManagerSettings()).toMatchObject({
    readwiseApiMigrationCompleted: true, readwiseSourceMode: 'off'
  });

  const enabled = saveImportManagerSettings({ ...disabled, readwiseSourceMode: 'api' });
  expect(enabled.readwiseSourceMode).toBe('api');
  expect(loadImportManagerSettings()).toMatchObject({
    readwiseApiMigrationCompleted: true, readwiseSourceMode: 'api'
  });
});

it('starts a new library with Readwise off', () => {
  expect(loadImportManagerSettings()).toMatchObject({
    readwiseSourceMode: 'off', readwiseSourceModeConflict: []
  });
});

it('reads a stored folder mode as off and keeps the stored value until the mode changes', () => {
  saveJsonSetting('readwise_source_mode', { mode: 'relay', version: 1 });

  const loaded = loadImportManagerSettings();
  expect(loaded).toMatchObject({ readwiseSourceMode: 'off', readwiseSourceModeConflict: [] });
  saveImportManagerSettings({ ...loaded, detailsOpen: false });

  expect(loadJsonSetting('readwise_source_mode')).toEqual({ mode: 'relay', version: 1 });
});

it.each([
  ['a stale conflict from an earlier version', { completion: COMPLETION, mode: 'relay', version: 1 }],
  ['no copy of the completion', { mode: 'off', version: 1 }],
  ['an outdated copy of the completion', {
    completion: { ...COMPLETION, completedAt: 'older' }, mode: 'off', version: 1
  }]
])('turns API mode back on without migrating again despite %s', (_case, stored) => {
  saveCompletedCutover();
  saveJsonSetting('readwise_source_mode', stored);
  saveJsonSetting('readwise_source_mode_conflict', {
    reasons: ['completion_conflicts_with_mode'], version: 1
  });

  expect(loadImportManagerSettings()).toMatchObject({
    readwiseApiMigrationCompleted: true, readwiseSourceMode: 'off', readwiseSourceModeConflict: []
  });
  saveImportManagerSettings({ ...loadImportManagerSettings(), readwiseSourceMode: 'api' });

  expect(loadImportManagerSettings()).toMatchObject({
    readwiseSourceMode: 'api', readwiseSourceModeConflict: []
  });
  expect(loadJsonSetting('readwise_source_mode')).toEqual({
    completion: COMPLETION, mode: 'api', version: 1
  });
});

it('treats an unfinished migration as off without reporting a conflict', () => {
  saveJsonSetting('readwise_source_cutover_v2', {
    annotations: [], batchId: 'batch-1', cohortDocumentIds: [], completedAt: 'started',
    documents: [], phase: 'indexing', retiredNodeIds: [], sourceHost: 'This Mac',
    startedAt: 'start', status: 'migration-in-progress', version: 2
  });
  expect(loadImportManagerSettings()).toMatchObject({
    readwiseApiMigrationCompleted: false, readwiseSourceMode: 'off', readwiseSourceModeConflict: []
  });
});

function saveCompletedCutover() {
  saveJsonSetting('readwise_source_cutover_v2', {
    annotations: [], batchId: COMPLETION.batchId, cohortDocumentIds: [],
    completedAt: COMPLETION.completedAt, completionVersion: 7, documents: [], phase: null,
    retiredNodeIds: [], sourceHost: COMPLETION.sourceHost, startedAt: COMPLETION.startedAt,
    status: 'api', version: 2
  });
}
