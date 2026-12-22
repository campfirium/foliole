import fs from 'node:fs';
import path from 'node:path';

import { app } from 'electron';

import { appendMainProcessDiagnosticLog } from './diagnostics/mainProcessDiagnostics.js';
import { loadMacosSecurityScopedBookmarkAdapter } from './macosSecurityScopedBookmarksNative.js';

interface StoredBookmark {
  bookmark: string;
  path: string;
}

type BookmarkStore =
  | { entries: StoredBookmark[]; status: 'ready' }
  | { entries: []; status: 'damaged' | 'unreadable' };

const activeBookmarks = new Map<string, () => void>();
const BOOKMARKS_FILENAME = 'security-scoped-bookmarks.json';
const STALE_BOOKMARK_ERROR = 'bookmarkDataIsStale';

export function shouldRequestSecurityScopedBookmarks() {
  return process.mas === true;
}

export function persistSecurityScopedBookmark(selectedPath: string, bookmark: string | undefined) {
  if (!shouldRequestSecurityScopedBookmarks() || !bookmark) return;
  activateBookmark(selectedPath, bookmark);
  const store = readStoredBookmarks();
  // The grant works for this session; an unreadable file may still hold the library folder's only grant.
  if (store.status === 'unreadable') return;
  if (store.status === 'damaged') fs.renameSync(resolveStorePath(), `${resolveStorePath()}.invalid`);
  writeStoredBookmarks([
    ...store.entries.filter((entry) => entry.path !== selectedPath),
    { bookmark, path: selectedPath }
  ]);
}

export function restoreSecurityScopedBookmarks() {
  if (!shouldRequestSecurityScopedBookmarks()) return;
  for (const entry of readStoredBookmarks().entries) activateBookmark(entry.path, entry.bookmark);
}

export function stopSecurityScopedBookmarks() {
  for (const stop of activeBookmarks.values()) stop();
  activeBookmarks.clear();
}

function activateBookmark(selectedPath: string, bookmark: string) {
  if (activeBookmarks.has(selectedPath)) return;
  try {
    const stopAccessing = app.startAccessingSecurityScopedResource(bookmark);
    activeBookmarks.set(selectedPath, () => stopAccessing());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes(STALE_BOOKMARK_ERROR)) refreshStaleBookmark(selectedPath, bookmark);
    else logRestoreFailure(selectedPath, 'activate_failed', message);
  }
}

/** Electron refuses a stale bookmark outright, although macOS still grants access long enough to recreate it. */
function refreshStaleBookmark(folderPath: string, bookmark: string) {
  const loaded = loadMacosSecurityScopedBookmarkAdapter();
  if (loaded.status !== 'ready') return logRestoreFailure(folderPath, loaded.status, loaded.message);
  const { adapter } = loaded;
  const resolved = adapter.resolveAndStart(bookmark);
  if (!resolved.ok) return logRestoreFailure(folderPath, resolved.errorCode, resolved.message);
  if (normalizeFolderPath(resolved.resolvedPath) !== normalizeFolderPath(folderPath)) {
    adapter.stop(resolved.handle);
    return logRestoreFailure(folderPath, 'resolved_path_changed', resolved.resolvedPath);
  }
  const refreshed = adapter.createAndStart(folderPath);
  if (!refreshed.ok) {
    activeBookmarks.set(folderPath, () => adapter.stop(resolved.handle));
    return logRestoreFailure(folderPath, refreshed.errorCode, refreshed.message);
  }
  adapter.stop(resolved.handle);
  activeBookmarks.set(folderPath, () => adapter.stop(refreshed.handle));
  try {
    const store = readStoredBookmarks();
    if (store.status !== 'ready') return;
    writeStoredBookmarks(store.entries.map((entry) => (
      entry.path === folderPath ? { bookmark: refreshed.bookmark, path: folderPath } : entry
    )));
  } catch (error) {
    logRestoreFailure(folderPath, 'stale_persist_failed', error instanceof Error ? error.message : String(error));
  }
}

function normalizeFolderPath(folderPath: string) {
  return path.posix.resolve(folderPath).normalize('NFC');
}

function logRestoreFailure(folderPath: string, errorCode: string, message: string) {
  appendMainProcessDiagnosticLog('macos_folder_bookmark_restore_failed', { errorCode, folderPath, message });
}

function readStoredBookmarks(): BookmarkStore {
  try {
    const parsed = JSON.parse(fs.readFileSync(resolveStorePath(), 'utf8')) as unknown;
    if (Array.isArray(parsed)) return { entries: parsed.filter(isStoredBookmark), status: 'ready' };
    logInvalidStore('invalid_shape');
    return { entries: [], status: 'damaged' };
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return { entries: [], status: 'ready' };
    }
    const damaged = error instanceof SyntaxError;
    logInvalidStore(damaged ? 'invalid_json' : 'read_failed');
    return { entries: [], status: damaged ? 'damaged' : 'unreadable' };
  }
}

function logInvalidStore(errorCode: string) {
  appendMainProcessDiagnosticLog('macos_folder_bookmark_store_invalid', { errorCode, storePath: resolveStorePath() });
}

function writeStoredBookmarks(entries: StoredBookmark[]) {
  const target = resolveStorePath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(entries)}\n`, { mode: 0o600 });
  fs.renameSync(temporary, target);
}

function resolveStorePath() {
  return path.join(app.getPath('userData'), BOOKMARKS_FILENAME);
}

function isStoredBookmark(value: unknown): value is StoredBookmark {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.bookmark === 'string' && entry.bookmark.length > 0 &&
    typeof entry.path === 'string' && path.isAbsolute(entry.path);
}
