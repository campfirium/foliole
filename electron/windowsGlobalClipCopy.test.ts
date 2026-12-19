// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  clipboardText: 'old clipboard',
  heldPolls: 0,
  log: vi.fn(),
  nativeError: null as Error | null,
  sendCopy: vi.fn(),
  sequence: 1
}));

vi.mock('electron', () => ({
  app: { on: vi.fn() },
  BrowserWindow: Object.assign(vi.fn(), { getAllWindows: vi.fn(() => []) }),
  nativeTheme: { shouldUseDarkColors: false }
}));
// The reporter's PC: PowerShell needs longer to start than the shortcut can wait.
vi.mock('node:child_process', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  execFile: vi.fn((...args: unknown[]) => {
    (args.at(-1) as (error: Error) => void)(new Error('Command failed: powershell.exe'));
  })
}));
vi.mock('./windowsClipboardNative.js', () => ({
  loadWindowsClipboardAdapter: () => {
    if (runtime.nativeError) throw runtime.nativeError;
    return {
      clipboardSequenceNumber: () => runtime.sequence,
      sendCopy: runtime.sendCopy,
      triggerKeysDown: () => {
        runtime.heldPolls -= 1;
        return runtime.heldPolls >= 0;
      }
    };
  }
}));
vi.mock('./diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: runtime.log }));
vi.mock('./database/databaseReadiness.js', () => ({ waitForDatabaseReady: vi.fn(async () => undefined) }));
vi.mock('./ipc/importClipboard.js', () => ({ runClipboardImport: vi.fn(async () => null) }));
vi.mock('./ipc/importTextCapture.js', () => ({ runTextCaptureToInbox: vi.fn(async () => null) }));

import { runGlobalClipToInbox } from './globalClipToInbox.js';

function sourceAppCopies(text: string) {
  runtime.clipboardText = text;
  runtime.sequence += 1;
}

function pressShortcutOnWindows() {
  const runImport = vi.fn(async () => ({
    import_id: 'import-1', node_id: 'node-1', source_kind: 'text', source_name: runtime.clipboardText
  }));
  const showCapturePanel = vi.fn(async () => ({ type: 'cancelled' as const }));
  const result = runGlobalClipToInbox({
    clipboardRef: {
      availableFormats: () => ['text/plain'],
      clear: vi.fn(),
      readBookmark: () => ({ title: '', url: '' }),
      readBuffer: () => Buffer.from(runtime.clipboardText),
      readHTML: () => '',
      readImage: () => ({ isEmpty: () => true }) as never,
      readRTF: () => '',
      readText: () => runtime.clipboardText,
      write: vi.fn()
    },
    platform: 'win32',
    runImport: runImport as never,
    showCapturePanel,
    showDesktopToast: () => ({ close: vi.fn(), update: vi.fn() }),
    waitForReady: async () => undefined
  });
  return { result, runImport, showCapturePanel };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  runtime.clipboardText = 'old clipboard';
  runtime.heldPolls = 0;
  runtime.nativeError = null;
  runtime.sequence = 1;
  runtime.sendCopy.mockImplementation(() => sourceAppCopies('selected text'));
});

it('saves the Windows selection when PowerShell cannot start in time', async () => {
  const press = pressShortcutOnWindows();

  await expect(press.result).resolves.toMatchObject({ source_name: 'selected text' });
  expect(press.runImport).toHaveBeenCalledOnce();
  expect(press.showCapturePanel).not.toHaveBeenCalled();
});

it('saves a selection identical to what the clipboard already holds', async () => {
  runtime.sendCopy.mockImplementation(() => sourceAppCopies('old clipboard'));
  const press = pressShortcutOnWindows();

  await expect(press.result).resolves.toMatchObject({ source_name: 'old clipboard' });
  expect(press.showCapturePanel).not.toHaveBeenCalled();
});

it('waits for a source app that writes its copy in several steps', async () => {
  runtime.sendCopy.mockImplementation(() => {
    sourceAppCopies('');
    setTimeout(() => sourceAppCopies('selected text'), 30);
  });
  const press = pressShortcutOnWindows();

  await expect(press.result).resolves.toMatchObject({ source_name: 'selected text' });
});

it('opens the capture panel when nothing is selected', async () => {
  runtime.sendCopy.mockImplementation(() => undefined);
  const press = pressShortcutOnWindows();

  await press.result;
  expect(press.runImport).not.toHaveBeenCalled();
  expect(press.showCapturePanel).toHaveBeenCalledOnce();
  expect(runtime.log).not.toHaveBeenCalledWith('global_clip_copy_shortcut_failed', expect.anything());
});

it('copies only after the shortcut keys are released', async () => {
  runtime.heldPolls = 3;
  runtime.sendCopy.mockImplementation(() => {
    expect(runtime.heldPolls).toBeLessThan(0);
    sourceAppCopies('selected text');
  });
  const press = pressShortcutOnWindows();

  await press.result;
  expect(runtime.sendCopy).toHaveBeenCalledOnce();
  expect(press.runImport).toHaveBeenCalledOnce();
});

it('never sends copy while the shortcut keys stay held', async () => {
  vi.useFakeTimers();
  runtime.heldPolls = Number.POSITIVE_INFINITY;
  const press = pressShortcutOnWindows();

  await vi.advanceTimersByTimeAsync(2000);
  await press.result;
  expect(runtime.sendCopy).not.toHaveBeenCalled();
  expect(press.runImport).not.toHaveBeenCalled();
  expect(press.showCapturePanel).toHaveBeenCalledOnce();
});

it('records why copy failed and still offers the capture panel', async () => {
  runtime.nativeError = new Error('module missing');
  const press = pressShortcutOnWindows();

  await press.result;
  expect(runtime.log).toHaveBeenCalledWith('global_clip_copy_shortcut_failed', { error: runtime.nativeError });
  expect(press.showCapturePanel).toHaveBeenCalledOnce();
});
