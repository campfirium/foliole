// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const getPath = vi.hoisted(() => vi.fn());
const startAccessing = vi.hoisted(() => vi.fn());
const log = vi.hoisted(() => vi.fn());
const adapter = vi.hoisted(() => ({ createAndStart: vi.fn(), resolveAndStart: vi.fn(), stop: vi.fn(() => true) }));

vi.mock('electron', () => ({
  app: {
    getPath,
    startAccessingSecurityScopedResource: startAccessing
  }
}));

vi.mock('./diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: log }));
vi.mock('./macosSecurityScopedBookmarksNative.js', () => ({
  loadMacosSecurityScopedBookmarkAdapter: () => ({ adapter, status: 'ready' })
}));

import {
  persistSecurityScopedBookmark,
  restoreSecurityScopedBookmarks,
  stopSecurityScopedBookmarks
} from './securityScopedBookmarks.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-security-bookmarks-'));
  getPath.mockReturnValue(tempRoot);
  startAccessing.mockReset();
  startAccessing.mockReturnValue(vi.fn());
  log.mockClear();
  adapter.createAndStart.mockReset();
  adapter.resolveAndStart.mockReset();
  adapter.stop.mockClear();
  Object.defineProperty(process, 'mas', { configurable: true, value: true });
});

afterEach(async () => {
  stopSecurityScopedBookmarks();
  Object.defineProperty(process, 'mas', { configurable: true, value: false });
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('persists and restores a selected directory bookmark in MAS builds', async () => {
  const stopFirst = vi.fn();
  const stopRestored = vi.fn();
  startAccessing.mockReturnValueOnce(stopFirst).mockReturnValueOnce(stopRestored);

  persistSecurityScopedBookmark('/library', 'bookmark-data');
  expect(startAccessing).toHaveBeenCalledWith('bookmark-data');
  await expect(fs.readFile(path.join(tempRoot, 'security-scoped-bookmarks.json'), 'utf8'))
    .resolves.toBe(`${JSON.stringify([{ bookmark: 'bookmark-data', path: '/library' }])}\n`);

  stopSecurityScopedBookmarks();
  expect(stopFirst).toHaveBeenCalledOnce();
  restoreSecurityScopedBookmarks();
  expect(startAccessing).toHaveBeenLastCalledWith('bookmark-data');
  stopSecurityScopedBookmarks();
  expect(stopRestored).toHaveBeenCalledOnce();
});

it('does not persist bookmarks outside MAS builds', async () => {
  Object.defineProperty(process, 'mas', { configurable: true, value: false });
  persistSecurityScopedBookmark('/library', 'bookmark-data');
  expect(startAccessing).not.toHaveBeenCalled();
  await expect(fs.stat(path.join(tempRoot, 'security-scoped-bookmarks.json'))).rejects.toThrow();
});

const STALE_ERROR = 'bookmarkDataIsStale - try recreating the bookmark';
const storePath = () => path.join(tempRoot, 'security-scoped-bookmarks.json');
const writeStore = (entries: unknown) => fs.writeFile(storePath(), JSON.stringify(entries));
const readStore = async () => JSON.parse(await fs.readFile(storePath(), 'utf8')) as unknown;

it('refreshes a stale folder bookmark so the library stays reachable', async () => {
  await writeStore([{ bookmark: 'stale', path: '/library' }, { bookmark: 'other', path: '/import' }]);
  startAccessing.mockImplementationOnce(() => { throw new Error(STALE_ERROR); });
  adapter.resolveAndStart.mockReturnValue({ bookmark: 'stale', handle: 1, ok: true, resolvedPath: '/library', stale: true });
  adapter.createAndStart.mockReturnValue({ bookmark: 'fresh', handle: 2, ok: true, resolvedPath: '/library', stale: false });

  restoreSecurityScopedBookmarks();

  expect(adapter.resolveAndStart).toHaveBeenCalledWith('stale');
  expect(adapter.stop).toHaveBeenCalledWith(1);
  await expect(readStore()).resolves.toEqual([{ bookmark: 'fresh', path: '/library' }, { bookmark: 'other', path: '/import' }]);
  stopSecurityScopedBookmarks();
  expect(adapter.stop).toHaveBeenCalledWith(2);
});

it('keeps the access a stale bookmark still grants when it cannot be recreated', async () => {
  await writeStore([{ bookmark: 'stale', path: '/library' }]);
  startAccessing.mockImplementationOnce(() => { throw new Error(STALE_ERROR); });
  adapter.resolveAndStart.mockReturnValue({ bookmark: 'stale', handle: 1, ok: true, resolvedPath: '/library', stale: true });
  adapter.createAndStart.mockReturnValue({ errorCode: 'create_failed', message: 'denied', ok: false });

  restoreSecurityScopedBookmarks();

  expect(adapter.stop).not.toHaveBeenCalled();
  await expect(readStore()).resolves.toEqual([{ bookmark: 'stale', path: '/library' }]);
  expect(log).toHaveBeenCalledWith('macos_folder_bookmark_restore_failed', expect.objectContaining({ errorCode: 'create_failed' }));
});

it('does not grant a folder that a stale bookmark now resolves to somewhere else', async () => {
  await writeStore([{ bookmark: 'stale', path: '/library' }]);
  startAccessing.mockImplementationOnce(() => { throw new Error(STALE_ERROR); });
  adapter.resolveAndStart.mockReturnValue({ bookmark: 'stale', handle: 1, ok: true, resolvedPath: '/moved', stale: true });

  restoreSecurityScopedBookmarks();

  expect(adapter.stop).toHaveBeenCalledWith(1);
  expect(adapter.createAndStart).not.toHaveBeenCalled();
});

it('logs a bookmark that cannot be activated and restores the others', async () => {
  await writeStore([{ bookmark: 'gone', path: '/library' }, { bookmark: 'good', path: '/import' }]);
  startAccessing.mockImplementationOnce(() => { throw new Error('NSError: file does not exist'); });

  restoreSecurityScopedBookmarks();

  expect(log).toHaveBeenCalledWith('macos_folder_bookmark_restore_failed', expect.objectContaining({ folderPath: '/library' }));
  expect(startAccessing).toHaveBeenLastCalledWith('good');
  expect(adapter.resolveAndStart).not.toHaveBeenCalled();
});

it('replaces an outdated grant when the user selects the same folder again', async () => {
  const stopFirst = vi.fn();
  startAccessing.mockReturnValueOnce(stopFirst);
  persistSecurityScopedBookmark('/library', 'first');
  persistSecurityScopedBookmark('/library', 'second');
  await expect(readStore()).resolves.toEqual([{ bookmark: 'second', path: '/library' }]);
});

it('keeps a damaged bookmark file aside instead of overwriting it', async () => {
  await fs.writeFile(storePath(), '[{"bookmark":"library-grant","path":"/libr');

  persistSecurityScopedBookmark('/import', 'new');

  await expect(readStore()).resolves.toEqual([{ bookmark: 'new', path: '/import' }]);
  await expect(fs.readFile(`${storePath()}.invalid`, 'utf8')).resolves.toContain('library-grant');
  expect(log).toHaveBeenCalledWith('macos_folder_bookmark_store_invalid', expect.objectContaining({ errorCode: 'invalid_json' }));
});

it('leaves saved bookmarks untouched when the file exists but cannot be read', async () => {
  await fs.mkdir(storePath());

  persistSecurityScopedBookmark('/import', 'new');

  expect((await fs.stat(storePath())).isDirectory()).toBe(true);
  expect(startAccessing).toHaveBeenCalledWith('new');
  expect(log).toHaveBeenCalledWith('macos_folder_bookmark_store_invalid', expect.objectContaining({ errorCode: 'read_failed' }));
});

it('keeps the previous bookmarks when a write is interrupted', async () => {
  await writeStore([{ bookmark: 'library-grant', path: '/library' }]);
  await fs.mkdir(`${storePath()}.${process.pid}.tmp`);

  expect(() => persistSecurityScopedBookmark('/import', 'new')).toThrow();

  await expect(readStore()).resolves.toEqual([{ bookmark: 'library-grant', path: '/library' }]);
});
