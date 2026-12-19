import { appendMainProcessDiagnosticLog } from './diagnostics/mainProcessDiagnostics.js';
import { loadWindowsClipboardAdapter, type WindowsClipboardAdapter } from './windowsClipboardNative.js';

const KEY_RELEASE_TIMEOUT_MS = 1000;
const KEY_POLL_INTERVAL_MS = 10;
const COPY_WAIT_TIMEOUT_MS = 500;
const COPY_POLL_INTERVAL_MS = 25;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// A trigger letter still held when its modifiers are gone auto-repeats as typed
// text and would replace the selection, so copy only after every key is up.
async function waitForTriggerKeysRelease(triggerKeysDown: () => boolean) {
  const startedAt = Date.now();
  while (triggerKeysDown()) {
    if (Date.now() - startedAt >= KEY_RELEASE_TIMEOUT_MS) {
      throw new Error('Global capture shortcut keys were still held');
    }
    await delay(KEY_POLL_INTERVAL_MS);
  }
}

// Source apps write one copy as several formats, so wait until the writes settle.
async function waitForClipboardWrite(adapter: WindowsClipboardAdapter, before: number) {
  const startedAt = Date.now();
  let last = before;
  while (Date.now() - startedAt <= COPY_WAIT_TIMEOUT_MS) {
    await delay(COPY_POLL_INTERVAL_MS);
    const current = adapter.clipboardSequenceNumber();
    if (current !== before && current === last) return true;
    last = current;
  }
  return last !== before;
}

/** Copies the source app's selection; resolves to whether the app wrote the clipboard. */
export async function runWindowsGlobalClipCopy() {
  try {
    const adapter = loadWindowsClipboardAdapter();
    await waitForTriggerKeysRelease(adapter.triggerKeysDown);
    const before = adapter.clipboardSequenceNumber();
    adapter.sendCopy();
    return await waitForClipboardWrite(adapter, before);
  } catch (error) {
    appendMainProcessDiagnosticLog('global_clip_copy_shortcut_failed', { error });
    return false;
  }
}
