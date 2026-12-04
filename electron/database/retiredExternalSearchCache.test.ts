// @vitest-environment node

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const log = vi.hoisted(() => vi.fn());
vi.mock('../diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: log }));

import { removeRetiredExternalSearchCache } from './retiredExternalSearchCache.js';

let directory = '';
const file = (name: string) => path.join(directory, name);
const databasePath = () => file('foliole.db');

beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'foliole-retired-cache-'));
  log.mockClear();
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

it('removes both generations of the retired cache and leaves the other databases', () => {
  const retired = ['foliole-external.db', 'foliole-external.db-wal', 'foliole-external.db-shm', 'external-search-cache.db'];
  const kept = ['foliole.db', 'foliole-index.db'];
  for (const name of [...retired, ...kept]) writeFileSync(file(name), name);

  removeRetiredExternalSearchCache(databasePath());
  removeRetiredExternalSearchCache(databasePath());

  expect(retired.filter((name) => existsSync(file(name)))).toEqual([]);
  expect(kept.filter((name) => existsSync(file(name)))).toEqual(kept);
  expect(log).not.toHaveBeenCalled();
});

it('reports a cache it cannot remove without failing startup, and removes it on a later start', () => {
  mkdirSync(file('foliole-external.db'));

  expect(() => removeRetiredExternalSearchCache(databasePath())).not.toThrow();
  expect(log).toHaveBeenCalledWith('retired_external_search_cache_removal_failed', expect.anything());

  rmSync(file('foliole-external.db'), { recursive: true });
  writeFileSync(file('foliole-external.db'), 'cache');
  removeRetiredExternalSearchCache(databasePath());
  expect(existsSync(file('foliole-external.db'))).toBe(false);
});
