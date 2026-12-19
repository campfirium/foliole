import { createRequire } from 'node:module';

export interface WindowsClipboardAdapter {
  clipboardSequenceNumber: () => number;
  /** Throws `windows_clipboard_open_failed` while another app holds the clipboard. */
  readFileDropList: () => string[];
  sendCopy: () => void;
  triggerKeysDown: () => boolean;
}

let cachedAdapter: WindowsClipboardAdapter | null = null;

export function loadWindowsClipboardAdapter(): WindowsClipboardAdapter {
  cachedAdapter ??= createRequire(import.meta.url)('@foliole/windows-clipboard') as WindowsClipboardAdapter;
  return cachedAdapter;
}
