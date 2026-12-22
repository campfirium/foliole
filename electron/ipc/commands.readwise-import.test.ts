// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

import { handleInvokeRequest } from './commands.js';

const {
  mockWindow,
  otherWindow,
  refreshReadwiseApiScheduler,
  runReadwiseReaderImport
} = vi.hoisted(() => ({
  mockWindow: {
    close: vi.fn(),
    isDestroyed: vi.fn(() => false),
    isMaximized: vi.fn(() => false),
    maximize: vi.fn(),
    minimize: vi.fn(),
    unmaximize: vi.fn(),
    webContents: { send: vi.fn(), toggleDevTools: vi.fn() }
  },
  otherWindow: { isDestroyed: () => false, webContents: { send: vi.fn() } },
  refreshReadwiseApiScheduler: vi.fn(),
  runReadwiseReaderImport: vi.fn()
}));

vi.mock('../database/attachmentResourceDescription.js', () => ({ currentLibraryScope: () => 'library' }));

vi.mock('electron', () => ({
  BrowserWindow: {
    fromWebContents: vi.fn(() => mockWindow),
    getAllWindows: vi.fn(() => [mockWindow, otherWindow]),
    getFocusedWindow: vi.fn(() => mockWindow)
  },
  app: { exit: vi.fn(), getVersion: () => '1.0.0', relaunch: vi.fn() },
  dialog: { showOpenDialog: vi.fn() },
  shell: { openExternal: vi.fn(), openPath: vi.fn() }
}));

vi.mock('../import/readwiseReaderImportRun.js', () => ({ runReadwiseReaderImport }));
vi.mock('../import/readwiseApiScheduler.js', () => ({ refreshReadwiseApiScheduler }));
vi.mock('./menu.js', () => ({ syncAppMenuState: vi.fn() }));
vi.mock('./paths.js', () => ({
  resolveAppPaths: vi.fn().mockReturnValue({
    app_cache_dir: '/cache',
    app_config_dir: '/config',
    app_data_dir: '/data',
    app_log_dir: '/log'
  })
}));
vi.mock('./storage.js', () => ({
  loadAppSettingsState: vi.fn().mockResolvedValue({}),
  saveAppSettingsState: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../reviewSchedulerSettings.js', () => ({
  loadReviewSchedulerSettings: vi.fn().mockReturnValue({}),
  saveReviewSchedulerSettings: vi.fn().mockReturnValue({})
}));
vi.mock('./boot.js', () => ({
  appendBootEvent: vi.fn(),
  bootReport: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('./review.js', () => ({
  reviewGrade: vi.fn().mockReturnValue({ reviewed_at: '2026-03-04T00:00:00.000Z', card: {} }),
  reviewPreview: vi.fn().mockReturnValue(null)
}));
vi.mock('./storageCommands.js', () => ({
  handleStorageCommand: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../import/keepImportService.js', () => ({ previewKeepImportRule: vi.fn() }));
vi.mock('./importTextFile.js', () => ({
  runTextFileImport: vi.fn(),
  selectImportTextFile: vi.fn()
}));
vi.mock('./importClipboard.js', () => ({ runClipboardImport: vi.fn() }));
vi.mock('./importDirectory.js', () => ({ runDirectoryImport: vi.fn() }));
vi.mock('./fonts.js', () => ({ listSystemFonts: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  runReadwiseReaderImport.mockResolvedValue({
    completed_at: '2026-05-11T00:00:00.000Z',
    failed_count: 0,
    imported_count: 1,
    source_count: 1,
    status: 'completed'
  });
});

it('routes the Readwise import through native invoke without announcing a workspace change itself', async () => {
  await expect(
    handleInvokeRequest({ command: 'run_readwise_reader_import', args: { settings: { readwiseRootPath: '/Readwise' } } })
  ).resolves.toMatchObject({ status: 'completed' });

  expect(runReadwiseReaderImport).toHaveBeenCalledWith({
    settings: { readwiseRootPath: '/Readwise' },
    window: mockWindow
  });
  expect(refreshReadwiseApiScheduler).toHaveBeenCalledTimes(1);
  expect(mockWindow.webContents.send).not.toHaveBeenCalled();
  expect(otherWindow.webContents.send).not.toHaveBeenCalled();
});
