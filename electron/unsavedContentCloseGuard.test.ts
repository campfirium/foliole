// @vitest-environment node

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  settleUnsavedContentBeforeClose,
  settleUnsavedContentForWindows,
  type ConfirmUnsavedContentClose
} from './unsavedContentCloseGuard.js';

function createWindow(flush: () => Promise<unknown>) {
  return {
    isDestroyed: vi.fn(() => false),
    webContents: {
      executeJavaScript: vi.fn(flush),
      isCrashed: vi.fn(() => false),
      isDestroyed: vi.fn(() => false),
      isLoadingMainFrame: vi.fn(() => false)
    }
  } as never as Parameters<ConfirmUnsavedContentClose>[0] & { webContents: { executeJavaScript: ReturnType<typeof vi.fn> } };
}

function answerWhenWithdrawn() {
  return vi.fn<ConfirmUnsavedContentClose>((_window, stored) => new Promise((resolve) => {
    stored.addEventListener('abort', () => resolve('keep-open'));
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('closes without asking once the content is stored', async () => {
  const confirm = vi.fn<ConfirmUnsavedContentClose>();
  await expect(settleUnsavedContentBeforeClose(createWindow(async () => true), confirm)).resolves.toBe(true);
  expect(confirm).not.toHaveBeenCalled();
});

it.each([
  ['fails', async () => false],
  ['throws', async () => { throw new Error('disk full'); }],
  ['takes too long', () => new Promise(() => undefined)]
])('asks before closing when saving %s and follows the answer', async (_label, flush) => {
  for (const [choice, mayClose] of [['keep-open', false], ['discard', true]] as const) {
    const confirm = vi.fn<ConfirmUnsavedContentClose>(async () => choice);
    const result = settleUnsavedContentBeforeClose(createWindow(flush), confirm);
    await vi.advanceTimersByTimeAsync(2500);
    await expect(result).resolves.toBe(mayClose);
    expect(confirm).toHaveBeenCalledTimes(1);
  }
});

it('keeps saving while asking, then withdraws the question and closes', async () => {
  let failures = 3;
  const confirm = answerWhenWithdrawn();
  const result = settleUnsavedContentBeforeClose(createWindow(async () => failures-- <= 0), confirm);
  await vi.advanceTimersByTimeAsync(5000);
  await expect(result).resolves.toBe(true);
  expect(confirm).toHaveBeenCalledTimes(1);
});

it('withdraws the question when a slow save finishes', async () => {
  const confirm = answerWhenWithdrawn();
  const window = createWindow(() => new Promise((resolve) => { setTimeout(() => resolve(true), 8000); }));
  const result = settleUnsavedContentBeforeClose(window, confirm);
  await vi.advanceTimersByTimeAsync(8000);
  await expect(result).resolves.toBe(true);
  expect(window.webContents.executeJavaScript).toHaveBeenCalledTimes(1);
});

it('stops saving attempts after the user keeps the window open', async () => {
  const window = createWindow(async () => false);
  await settleUnsavedContentBeforeClose(window, async () => 'keep-open');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(window.webContents.executeJavaScript).toHaveBeenCalledTimes(1);
});

it.each(['isCrashed', 'isLoadingMainFrame'] as const)('does not ask about a page that %s', async (state) => {
  const window = createWindow(async () => false);
  vi.mocked(window.webContents[state]).mockReturnValue(true);
  const confirm = vi.fn<ConfirmUnsavedContentClose>();
  await expect(settleUnsavedContentBeforeClose(window, confirm)).resolves.toBe(true);
  expect(confirm).not.toHaveBeenCalled();
});

it('asks once when closing is requested again', async () => {
  let answer!: (choice: 'keep-open') => void;
  const confirm = vi.fn<ConfirmUnsavedContentClose>(() => new Promise((resolve) => { answer = resolve; }));
  const window = createWindow(async () => false);
  const results = [settleUnsavedContentBeforeClose(window, confirm), settleUnsavedContentBeforeClose(window, confirm)];
  await vi.advanceTimersByTimeAsync(0);
  answer('keep-open');
  await expect(Promise.all(results)).resolves.toEqual([false, false]);
  expect(confirm).toHaveBeenCalledTimes(1);
});

it('leaves the remaining windows alone once one is kept open', async () => {
  const later = createWindow(async () => true);
  await expect(settleUnsavedContentForWindows([createWindow(async () => false), later], async () => 'keep-open'))
    .resolves.toBe(false);
  expect(later.webContents.executeJavaScript).not.toHaveBeenCalled();
});
