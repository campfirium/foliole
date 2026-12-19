// @vitest-environment node

import { expect, it, vi } from 'vitest';

const { clipboardImage, electronMocks } = vi.hoisted(() => {
  const image = {
    isEmpty: vi.fn(() => true)
  };
  return {
    clipboardImage: image,
    electronMocks: {
      app: { on: vi.fn() },
      clipboard: {
        availableFormats: vi.fn(() => []),
        clear: vi.fn(),
        readBookmark: vi.fn(() => ({ title: '', url: '' })),
        readBuffer: vi.fn(() => Buffer.alloc(0)),
        readHTML: vi.fn(() => ''),
        readImage: vi.fn(() => image),
        readRTF: vi.fn(() => ''),
        readText: vi.fn(() => ''),
        write: vi.fn()
      },
      globalShortcut: {
        register: vi.fn(() => true),
        unregister: vi.fn()
      },
      BrowserWindow: Object.assign(vi.fn(function BrowserWindow() {
        return {};
      }), { getAllWindows: vi.fn(() => []) }),
      nativeTheme: {
        shouldUseDarkColors: false
      },
      Notification: vi.fn(),
      screen: {
        getPrimaryDisplay: vi.fn(() => ({
          workArea: { height: 900, width: 1400, x: 0, y: 0 }
        }))
      }
    }
  };
});

vi.mock('electron', () => electronMocks);
vi.mock('./diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: vi.fn() }));
vi.mock('./database/databaseReadiness.js', () => ({ waitForDatabaseReady: vi.fn(async () => undefined) }));
vi.mock('./ipc/importClipboard.js', () => ({ runClipboardImport: vi.fn(async () => null) }));
vi.mock('./ipc/importTextCapture.js', () => ({ runTextCaptureToInbox: vi.fn(async () => null) }));

import { runGlobalClipToInbox } from './globalClipToInbox.js';

it('opens workspace capture without requesting accessibility access or sending a copy shortcut', async () => {
  const runMacosCopy = vi.fn();
  const runWindowsCopy = vi.fn();
  const showCapturePanel = vi.fn(async () => ({ type: 'cancelled' as const }));

  await expect(runGlobalClipToInbox({
    platform: 'darwin',
    runMacosCopy,
    runWindowsCopy,
    showCapturePanel
  }, 'panel')).resolves.toBeNull();

  expect(showCapturePanel).toHaveBeenCalledOnce();
  expect(runMacosCopy).not.toHaveBeenCalled();
  expect(runWindowsCopy).not.toHaveBeenCalled();
});

function createClipboardSnapshotSource(text: string, formats: string[]) {
  return {
    availableFormats: vi.fn(() => formats),
    clear: vi.fn(),
    readBookmark: vi.fn(() => ({ title: '', url: '' })),
    readBuffer: vi.fn((format: string) => (formats.includes(format) ? Buffer.from(text) : Buffer.alloc(0))),
    readHTML: vi.fn(() => ''),
    readImage: vi.fn(() => clipboardImage as never),
    readRTF: vi.fn(() => ''),
    readText: vi.fn(() => text),
    write: vi.fn()
  };
}

it('opens the capture panel when copy leaves the clipboard unchanged', async () => {
  const showCapturePanel = vi.fn(async () => ({ type: 'cancelled' as const }));
  const runWindowsCopy = vi.fn(async () => false);

  await expect(runGlobalClipToInbox({
    clipboardRef: createClipboardSnapshotSource('old clipboard', ['text/plain']),
    log: vi.fn(),
    runImport: vi.fn(),
    showCapturePanel,
    showDesktopToast: vi.fn(),
    runWindowsCopy,
    waitForReady: vi.fn(async () => undefined)
  })).resolves.toBeNull();

  expect(showCapturePanel).toHaveBeenCalledTimes(1);
  expect(runWindowsCopy).toHaveBeenCalledTimes(1);
});

it('reports copy adapter failures without using the capture panel or result toast', async () => {
  const showCapturePanel = vi.fn();
  const showDesktopToast = vi.fn();
  const presentIssue = vi.fn(async () => true);

  await expect(runGlobalClipToInbox({
    clipboardRef: createClipboardSnapshotSource('old clipboard', ['text/plain']),
    platform: 'darwin',
    runMacosCopy: vi.fn(async () => { throw new Error('copy adapter failed'); }),
    showCapturePanel,
    showDesktopToast,
    presentIssue
  })).resolves.toBeNull();

  expect(presentIssue).toHaveBeenCalledWith('copyFailed');
  expect(showCapturePanel).not.toHaveBeenCalled();
  expect(showDesktopToast).not.toHaveBeenCalled();
});

it.each([
  ['HTML / rich text', ['text/html', 'text/plain']],
  ['files', ['FileNameW', 'text/plain']]
])('imports copied %s through the complete clipboard importer', async (_label, formats) => {
  const log = vi.fn();
  const runImport = vi.fn(async () => ({
    import_id: 'import-1', node_id: 'node-1', source_kind: 'clipboard', source_name: 'Selection'
  }));
  const showCapturePanel = vi.fn(async () => ({ type: 'cancelled' as const }));
  const toast = { close: vi.fn(), update: vi.fn() };
  const showDesktopToast = vi.fn(() => toast);
  const runWindowsCopy = vi.fn(async () => true);

  await expect(runGlobalClipToInbox({
    clipboardRef: createClipboardSnapshotSource('copied content', formats),
    log,
    runImport: runImport as never,
    showCapturePanel,
    showDesktopToast,
    runWindowsCopy,
    waitForReady: vi.fn(async () => undefined)
  })).resolves.toMatchObject({ import_id: 'import-1' });

  expect(runWindowsCopy).toHaveBeenCalledTimes(1);
  expect(runImport).toHaveBeenCalledTimes(1);
  expect(showDesktopToast).toHaveBeenCalledWith('pending');
  expect(showCapturePanel).not.toHaveBeenCalled();
  expect(log.mock.calls.some(([event]) => event === 'global_clip_opening_capture_panel')).toBe(false);
});

it('imports copied images without opening the capture panel', async () => {
  clipboardImage.isEmpty.mockReturnValue(false);
  const runImport = vi.fn(async () => ({
    import_id: 'import-1', node_id: 'node-1', source_kind: 'image', source_name: 'Image'
  }));
  const showCapturePanel = vi.fn(async () => ({ type: 'cancelled' as const }));

  await runGlobalClipToInbox({
    clipboardRef: createClipboardSnapshotSource('', ['image/png']),
    runImport: runImport as never,
    showCapturePanel,
    showDesktopToast: vi.fn(() => ({ close: vi.fn(), update: vi.fn() })),
    runWindowsCopy: vi.fn(async () => true),
    waitForReady: vi.fn(async () => undefined)
  });

  expect(runImport).toHaveBeenCalledTimes(1);
  expect(showCapturePanel).not.toHaveBeenCalled();
});
