import { expect, it } from 'vitest';

import {
  GLOBAL_CAPTURE_COMMAND_ID,
  resolveGlobalCaptureAccelerators
} from './globalCaptureShortcut.js';

it('uses platform defaults when no global capture override exists', () => {
  expect(resolveGlobalCaptureAccelerators({}, 'darwin')).toEqual(['Alt+A']);
  expect(resolveGlobalCaptureAccelerators({}, 'win32')).toEqual(['Alt+Shift+C']);
  expect(resolveGlobalCaptureAccelerators({}, 'linux')).toEqual([]);
});

it('converts persisted unified hotkey labels into Electron accelerators', () => {
  const overrides = {
    [GLOBAL_CAPTURE_COMMAND_ID]: {
      primary: 'Cmd+Shift+X',
      secondary: 'Ctrl+Alt+F8'
    }
  };

  expect(resolveGlobalCaptureAccelerators(overrides, 'darwin')).toEqual([
    'Command+Shift+X',
    'Control+Alt+F8'
  ]);
});

it('rejects malformed persisted overrides and preserves the platform default', () => {
  expect(resolveGlobalCaptureAccelerators({
    [GLOBAL_CAPTURE_COMMAND_ID]: { primary: 'Cmd+Shift+Not a key' }
  }, 'darwin')).toEqual(['Alt+A']);
});

it('keeps the platform default when only a second shortcut was added', () => {
  const overrides = { [GLOBAL_CAPTURE_COMMAND_ID]: { secondary: 'Ctrl+U' } };
  expect(resolveGlobalCaptureAccelerators(overrides, 'win32')).toEqual(['Alt+Shift+C', 'Control+U']);
  expect(resolveGlobalCaptureAccelerators(overrides, 'darwin')).toEqual(['Alt+A', 'Control+U']);
});

it('drops a shortcut the user cleared instead of restoring the default', () => {
  const resolve = (entry: object) => resolveGlobalCaptureAccelerators({ [GLOBAL_CAPTURE_COMMAND_ID]: entry }, 'win32');
  expect(resolve({ primary: '' })).toEqual([]);
  expect(resolve({ primary: '', secondary: 'Ctrl+U' })).toEqual(['Control+U']);
});
