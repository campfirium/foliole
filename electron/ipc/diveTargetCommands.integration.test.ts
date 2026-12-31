// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, expect, it, vi } from 'vitest';

let root = os.tmpdir();

vi.mock('electron', () => ({
  app: { getPath: () => root, getVersion: () => '0.0.0', getName: () => 'test', isPackaged: false, on: () => undefined },
  BrowserWindow: { getAllWindows: () => [], getFocusedWindow: () => null, fromWebContents: () => null }
}));
vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: root, app_cache_dir: path.join(root, 'cache'),
    app_config_dir: path.join(root, 'config'), app_log_dir: path.join(root, 'logs')
  })
}));

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { closeDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { handleStorageCommand } from './storageCommands.js';

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-dive-target-'));
  initializeDatabase();
});

afterAll(async () => {
  closeDatabaseConnection();
  await fs.rm(root, { recursive: true, force: true });
});

// The dispatcher reports `undefined` as an unsupported command, so "no target" has to arrive as `null`.
it('answers for a Dive without a target date, before one is set and after it is cleared', async () => {
  const dive = await handleStorageCommand(NATIVE_COMMANDS.createDive, { title: 'Exam', sourceIds: [] }) as { id: string };
  const target = { targetDate: '2027-01-15', leadDays: 21 };
  const load = () => handleStorageCommand(NATIVE_COMMANDS.loadDiveTarget, { diveId: dive.id });
  const save = (value: unknown) => handleStorageCommand(NATIVE_COMMANDS.saveDiveTarget, { diveId: dive.id, target: value });

  expect.soft(await load()).toBeNull();
  expect(await save(target)).toEqual(target);
  expect(await load()).toEqual(target);
  expect.soft(await save(null)).toBeNull();
  expect.soft(await load()).toBeNull();
});
