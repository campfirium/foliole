// @vitest-environment node

import { expect, it } from 'vitest';

import { loadWindowsClipboardAdapter } from './windowsClipboardNative.js';

it.runIf(process.platform === 'win32')('loads the compiled Windows clipboard module', () => {
  const adapter = loadWindowsClipboardAdapter();

  expect(adapter.clipboardSequenceNumber()).toBeTypeOf('number');
  expect(adapter.readFileDropList()).toBeInstanceOf(Array);
  expect(adapter.sendCopy).toBeTypeOf('function');
  expect(adapter.triggerKeysDown()).toBeTypeOf('boolean');
});
