// @vitest-environment node
import { chmodSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ choose: vi.fn(), open: vi.fn(), quit: vi.fn(), relaunch: vi.fn() }));
const persist = vi.hoisted(() => vi.fn());
const sandboxed = vi.hoisted(() => ({ value: true }));
let root = '';
let library = '';

vi.mock('electron', () => ({
  app: { quit: native.quit, relaunch: native.relaunch },
  dialog: { showMessageBox: native.choose, showOpenDialog: native.open }
}));
vi.mock('./ipc/boot.js', () => ({ appendBootEvent: vi.fn() }));
vi.mock('./ipc/paths.js', () => ({ resolveAppPaths: () => ({ app_log_dir: path.join(root, 'logs') }) }));
vi.mock('./ipc/libraryPathBootstrap.js', () => ({ resolveBootstrapLibraryPaths: () => ({ library_home: library }) }));
vi.mock('./diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: vi.fn() }));
vi.mock('./startupBackupDirectoryRecovery.js', () => ({ recoverStartupBackupDirectory: vi.fn(async () => false) }));
vi.mock('./securityScopedBookmarks.js', () => ({
  persistSecurityScopedBookmark: persist,
  shouldRequestSecurityScopedBookmarks: () => sandboxed.value
}));

import { loadStartupErrorSurface } from './startupErrorSurface.js';

beforeEach(async () => {
  vi.resetAllMocks();
  sandboxed.value = true;
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-library-access-'));
  library = path.join(root, 'Foliole');
  await fs.mkdir(library);
  chmodSync(library, 0o000);
});
afterEach(async () => {
  chmodSync(library, 0o700);
  await fs.rm(root, { force: true, recursive: true });
});

async function failStartup() {
  const window = { isDestroyed: () => false, isVisible: () => true } as unknown as BrowserWindow;
  await loadStartupErrorSurface({
    error: new Error('unable to open database file'),
    loadMainWindow: vi.fn(),
    moduleLabel: 'Database migration',
    window
  });
}

function selectFolder(selectedPath: string, grantsAccess: boolean) {
  native.open.mockImplementationOnce(async () => {
    if (grantsAccess) chmodSync(library, 0o700);
    return { bookmarks: ['grant'], canceled: false, filePaths: [selectedPath] };
  });
}

it.skipIf(process.platform === 'win32')('lets the user choose the library folder again after its permission is lost', async () => {
  native.choose.mockResolvedValue({ response: 0 });
  selectFolder(library, true);
  await failStartup();
  expect(persist).toHaveBeenCalledWith(library, 'grant');
  expect(native.relaunch).toHaveBeenCalledOnce();
  expect(native.quit).toHaveBeenCalledOnce();
});

it.skipIf(process.platform === 'win32')('asks again instead of saving a folder that does not contain the library', async () => {
  native.choose.mockResolvedValueOnce({ response: 0 }).mockResolvedValueOnce({ response: 1 });
  selectFolder(path.join(root, 'Elsewhere'), false);
  await failStartup();
  expect(native.choose).toHaveBeenCalledTimes(2);
  expect(native.choose.mock.calls[1]?.[1]).toMatchObject({
    message: 'The folder you chose does not give access to your library'
  });
  expect(persist).not.toHaveBeenCalled();
  expect(native.relaunch).not.toHaveBeenCalled();
});

it('stays on the error page when the user cancels', async () => {
  native.choose.mockResolvedValue({ response: 1 });
  await failStartup();
  expect(native.open).not.toHaveBeenCalled();
  expect(native.quit).not.toHaveBeenCalled();
});

it('does not ask for a folder when the library is readable or the app is not sandboxed', async () => {
  sandboxed.value = false;
  await failStartup();
  sandboxed.value = true;
  chmodSync(library, 0o700);
  await failStartup();
  expect(native.choose).not.toHaveBeenCalled();
});
