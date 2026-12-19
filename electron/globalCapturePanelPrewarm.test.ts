// @vitest-environment node

import { afterEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../src/shared/config/appSettings.js';

const panelWindow = vi.hoisted(() => ({
  isDestroyed: vi.fn(() => false), loadURL: vi.fn(async () => undefined), on: vi.fn(),
  setIgnoreMouseEvents: vi.fn(), setOpacity: vi.fn(), webContents: { id: 11, on: vi.fn() }
}));

const database = vi.hoisted(() => ({ coordinator: null as null | { assertAccess: () => void } }));

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(function BrowserWindow() {
    return panelWindow;
  }),
  ipcMain: { on: vi.fn(), removeListener: vi.fn() },
  screen: { getPrimaryDisplay: vi.fn(() => ({ workArea: { height: 900, width: 1400, x: 0, y: 0 } })) }
}));
vi.mock('./database/connection.js', async () => {
  const { SqliteConnectionCoordinator } = await import('./database/sqliteConnectionCoordinator.js');
  const coordinator = new SqliteConnectionCoordinator();
  database.coordinator = coordinator;
  return { runWithDatabaseConnectionOwner: (execute: () => unknown) => coordinator.runExclusive(execute) };
});
vi.mock('./database/settingsStore.js', () => ({
  loadJsonSetting: () => {
    database.coordinator?.assertAccess();
    return { [APP_SETTINGS_STORAGE_KEYS.globalClipHintVisible]: 'false' };
  },
  saveJsonSetting: vi.fn()
}));
vi.mock('./globalCaptureFloatingSurface.js', () => ({ resolveFloatingTheme: async () => ({ strings: {} }) }));
vi.mock('./globalCapturePanelDrag.js', () => ({ bindGlobalCapturePanelDrag: vi.fn() }));
vi.mock('./globalCapturePreloadPath.js', () => ({ resolveGlobalCapturePreloadPath: () => '/preload.cjs' }));
vi.mock('./globalCapturePanelHtml.js', () => ({
  buildGlobalCapturePanelHtml: (options: { hintVisible: boolean }) => `hint:${options.hintVisible}`
}));

import { runWithDatabaseConnectionOwner } from './database/connection.js';
import { prepareGlobalCapturePanelWindow, resetGlobalCapturePanelWindowForTests } from './globalCapturePanel.js';

afterEach(() => resetGlobalCapturePanelWindowForTests());

it('waits for the database owner before reading settings during the startup prewarm', async () => {
  let finishStartupTask = () => {};
  const startupTask = runWithDatabaseConnectionOwner(() => new Promise<void>((resolve) => {
    finishStartupTask = resolve;
  }));

  prepareGlobalCapturePanelWindow();
  await new Promise((resolve) => setImmediate(resolve));
  expect(panelWindow.loadURL).not.toHaveBeenCalled();

  finishStartupTask();
  await startupTask;
  await vi.waitFor(() => expect(panelWindow.loadURL).toHaveBeenCalledWith('hint:false'));
});
