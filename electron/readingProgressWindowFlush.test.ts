// @vitest-environment node

import { beforeEach, expect, it, vi } from 'vitest';

import {
  allowWindowCloseWithoutReadingProgressFlush,
  bindWindowReadingProgressFlush,
  createWindowReadingProgressFlushOptions,
  flushWindowReadingProgress
} from './readingProgressWindowFlush.js';

function createWindowMock() {
  const listeners = new Map<string, Array<(event: { preventDefault: () => void }) => void>>();
  return {
    close: vi.fn(),
    hide: vi.fn(),
    isDestroyed: vi.fn(() => false),
    on: vi.fn((event: string, handler: (event: { preventDefault: () => void }) => void) => {
      const existing = listeners.get(event) ?? [];
      listeners.set(event, [...existing, handler]);
    }),
    webContents: {
      executeJavaScript: vi.fn(() => Promise.resolve(true)),
      isCrashed: vi.fn(() => false),
      isDestroyed: vi.fn(() => false),
      isLoadingMainFrame: vi.fn(() => false)
    },
    triggerClose() {
      const event = { preventDefault: vi.fn() };
      for (const handler of listeners.get('close') ?? []) {
        handler(event);
      }
      return event;
    }
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

it.each(['darwin', 'win32'] as const)('closes the main window after saving when background operation is enabled on %s', async (platform) => {
  const window = createWindowMock();
  const confirmUnsavedContent = vi.fn();
  bindWindowReadingProgressFlush(window as never, createWindowReadingProgressFlushOptions(
    platform, () => false, () => false, confirmUnsavedContent
  ));

  const event = window.triggerClose();
  await vi.waitFor(() => expect(window.close).toHaveBeenCalledTimes(1));
  expect(event.preventDefault).toHaveBeenCalled();
  // Content first, so the question can come up, then the reading position.
  expect(window.webContents.executeJavaScript).toHaveBeenCalledTimes(2);
  expect(confirmUnsavedContent).not.toHaveBeenCalled();
  expect(window.hide).not.toHaveBeenCalled();
});

it.each(['darwin', 'win32'] as const)('hands window close to normal app quit on %s when enabled', (platform) => {
  const window = createWindowMock();
  const quit = vi.fn(() => true);
  bindWindowReadingProgressFlush(window as never, createWindowReadingProgressFlushOptions(
    platform, () => false, quit, vi.fn()
  ));

  expect(window.triggerClose().preventDefault).toHaveBeenCalled();
  expect(quit).toHaveBeenCalledTimes(1);
  expect(window.close).not.toHaveBeenCalled();
});

it('executes the renderer close flush when available', async () => {
  const window = createWindowMock();

  await expect(flushWindowReadingProgress(window as never)).resolves.toBe(true);
  expect(window.webContents.executeJavaScript).toHaveBeenCalledWith(
    'Promise.all([globalThis.__folioleFlushReadingProgressBeforeClose?.() ?? true, globalThis.__folioleFlushPendingEditorDraftBeforeClose?.() ?? true, globalThis.__folioleFlushLocalFileBeforeClose?.() ?? true]).then((results) => results.every(Boolean))',
    true
  );
});

it('flushes once before allowing the window to close', async () => {
  const window = createWindowMock();
  bindWindowReadingProgressFlush(window as never);

  const closeEvent = window.triggerClose();
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(closeEvent.preventDefault).toHaveBeenCalledTimes(1);
  expect(window.webContents.executeJavaScript).toHaveBeenCalledTimes(1);
  expect(window.close).toHaveBeenCalledTimes(1);
});

it('continues closing when renderer close flush times out', async () => {
  vi.useFakeTimers();
  const window = createWindowMock();
  window.webContents.executeJavaScript.mockReturnValue(new Promise(() => undefined));
  bindWindowReadingProgressFlush(window as never);

  const closeEvent = window.triggerClose();
  await vi.advanceTimersByTimeAsync(2500);

  expect(closeEvent.preventDefault).toHaveBeenCalledTimes(1);
  expect(window.close).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

it('skips the flush after the window has already been approved to close', () => {
  const window = createWindowMock();
  bindWindowReadingProgressFlush(window as never);
  allowWindowCloseWithoutReadingProgressFlush(window as never);

  const closeEvent = window.triggerClose();

  expect(closeEvent.preventDefault).not.toHaveBeenCalled();
  expect(window.webContents.executeJavaScript).not.toHaveBeenCalled();
});

it('allows the close event through when the app is quitting', () => {
  const window = createWindowMock();
  bindWindowReadingProgressFlush(window as never, {
    shouldAllowClose: () => true
  });

  const closeEvent = window.triggerClose();

  expect(closeEvent.preventDefault).not.toHaveBeenCalled();
  expect(window.webContents.executeJavaScript).not.toHaveBeenCalled();
  expect(window.hide).not.toHaveBeenCalled();
});

it('leaves the window open when the user keeps it for unsaved content', async () => {
  const window = createWindowMock();
  window.webContents.executeJavaScript.mockResolvedValue(false);
  const confirmUnsavedContent = vi.fn(async () => 'keep-open' as const);
  bindWindowReadingProgressFlush(window as never, { confirmUnsavedContent });

  expect(window.triggerClose().preventDefault).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(confirmUnsavedContent).toHaveBeenCalledTimes(1));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(window.close).not.toHaveBeenCalled();
});
