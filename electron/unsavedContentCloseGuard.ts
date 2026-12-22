import type { BrowserWindow } from 'electron';

const SAVE_GRACE_MS = 2500;
const SAVE_RETRY_MS = 1000;
const FLUSH_CONTENT_SCRIPT = 'Promise.all([globalThis.__folioleFlushPendingEditorDraftBeforeClose?.() ?? true, globalThis.__folioleFlushLocalFileBeforeClose?.() ?? true]).then((results) => results.every(Boolean))';

type GuardedWindow = Pick<BrowserWindow, 'isDestroyed' | 'webContents'>;

/** Asks about content that is not stored yet. The signal aborts once it is, so the question can be withdrawn. */
export type ConfirmUnsavedContentClose<W extends GuardedWindow = BrowserWindow> =
  (window: W, stored: AbortSignal) => Promise<'discard' | 'keep-open'>;

const settling = new WeakMap<GuardedWindow, Promise<boolean>>();

// A crashed page has nothing left to save, and a page still loading has not accepted input yet.
function canHoldUnsavedContent(window: GuardedWindow) {
  return !window.isDestroyed() && !window.webContents.isDestroyed()
    && !window.webContents.isCrashed() && !window.webContents.isLoadingMainFrame();
}

async function flushContent(window: GuardedWindow) {
  try {
    return await window.webContents.executeJavaScript(FLUSH_CONTENT_SCRIPT, true) === true;
  } catch (error) {
    console.warn('[close-guard] content flush failed', error);
    return false;
  }
}

function delay(ms: number) {
  return new Promise<false>((resolve) => { setTimeout(() => resolve(false), ms); });
}

async function settle<W extends GuardedWindow>(window: W, confirm: ConfirmUnsavedContentClose<W>) {
  if (!canHoldUnsavedContent(window)) return true;
  let attempt = flushContent(window);
  if (await Promise.race([attempt, delay(SAVE_GRACE_MS)]) || !canHoldUnsavedContent(window)) return true;

  const stored = new AbortController();
  let answered = false;
  const keepSaving = async () => {
    while (!answered) {
      if (await attempt || !canHoldUnsavedContent(window)) {
        stored.abort();
        return;
      }
      await delay(SAVE_RETRY_MS);
      if (!answered) attempt = flushContent(window);
    }
  };
  void keepSaving();
  try {
    const choice = await confirm(window, stored.signal);
    return stored.signal.aborted || choice === 'discard';
  } finally {
    answered = true;
  }
}

/** Resolves true when the window may close: its content is stored, or the user chose to let it go. */
export function settleUnsavedContentBeforeClose<W extends GuardedWindow>(window: W, confirm: ConfirmUnsavedContentClose<W>) {
  const current = settling.get(window);
  if (current) return current;
  const pending = settle(window, confirm).finally(() => settling.delete(window));
  settling.set(window, pending);
  return pending;
}

export async function settleUnsavedContentForWindows<W extends GuardedWindow>(
  windows: W[],
  confirm: ConfirmUnsavedContentClose<W>
) {
  for (const window of windows) {
    if (!await settleUnsavedContentBeforeClose(window, confirm)) return false;
  }
  return true;
}
