// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getAppPath: vi.fn(() => '/app'), getLocale: vi.fn(() => 'en'), on: vi.fn() },
  BrowserWindow: Object.assign(vi.fn(), { getAllWindows: vi.fn(() => []) }),
  clipboard: {},
  dialog: {},
  ipcMain: { on: vi.fn() },
  screen: {},
  shell: {}
}));
vi.mock('./diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: vi.fn() }));
vi.mock('./database/databaseReadiness.js', () => ({ waitForDatabaseReady: vi.fn(async () => undefined) }));
vi.mock('./ipc/importClipboard.js', () => ({ runClipboardImport: vi.fn(async () => null) }));
vi.mock('./ipc/importTextCapture.js', () => ({ runTextCaptureToInbox: vi.fn(async () => null) }));

import type { GlobalCapturePanelResult } from './globalCapturePanel.js';
import { runGlobalClipToInbox } from './globalClipToInbox.js';
import { runTextCaptureToInbox } from './ipc/importTextCapture.js';

const savedCapture = { import_id: 'import-text', node_id: 'node-text', source_kind: 'text', source_name: 'quick thought' };

function createToastController() {
  return { close: vi.fn(), update: vi.fn() };
}

beforeEach(() => {
  vi.clearAllMocks();
});

it('reopens the panel with the typed text until it is stored', async () => {
  vi.mocked(runTextCaptureToInbox)
    .mockRejectedValueOnce(new Error('disk full'))
    .mockResolvedValueOnce(savedCapture as never);
  const showCapturePanel = vi.fn(async (draft?: string) => ({ text: draft ?? 'quick thought', type: 'text' as const }));

  const presentIssue = vi.fn(async () => true);
  await expect(runGlobalClipToInbox({
    presentIssue,
    showCapturePanel,
    showDesktopToast: vi.fn(() => createToastController()),
    waitForReady: vi.fn(async () => undefined)
  }, 'panel')).resolves.toMatchObject({ import_id: 'import-text' });

  expect(presentIssue.mock.calls).toEqual([['textNotSaved']]);

  expect(showCapturePanel.mock.calls).toEqual([[], ['quick thought']]);
  expect(vi.mocked(runTextCaptureToInbox).mock.calls).toEqual([['quick thought'], ['quick thought']]);
});

it('lets go of unsaved text when the reopened panel is dismissed', async () => {
  vi.mocked(runTextCaptureToInbox).mockRejectedValueOnce(new Error('disk full'));
  const showCapturePanel = vi.fn<(draft?: string) => Promise<GlobalCapturePanelResult>>()
    .mockResolvedValueOnce({ text: 'quick thought', type: 'text' })
    .mockResolvedValueOnce({ type: 'cancelled' });

  await expect(runGlobalClipToInbox({
    presentIssue: vi.fn(async () => true),
    showCapturePanel,
    showDesktopToast: vi.fn(() => createToastController()),
    waitForReady: vi.fn(async () => undefined)
  }, 'panel')).resolves.toBeNull();

  expect(showCapturePanel).toHaveBeenCalledTimes(2);
  expect(runTextCaptureToInbox).toHaveBeenCalledTimes(1);
});
